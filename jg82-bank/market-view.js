import { jg82BankRequest } from '../src/jg82BankSession.js';

const money = new Intl.NumberFormat('zh-TW');
const schoolDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'});
const dayLabel = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium'});
const cardStatus = {
  available:'可使用',pending:'待審核',approved:'已核准・待使用',active:'使用中',
  used:'已使用',expired:'已失效',returned:'已退回',cancelled:'已取消','term-unverified':'待核對購買學期',
};
const depositStatus = {pending:'待老師確認',approved:'已存入',returned:'已退回'};
const marketSections = [
  ['catalog','獎勵卡'],['cards','我的獎勵'],['deposits','集點本存入'],['history','市集交易紀錄'],
];
const pageSize = 6;
const benefitLabels = {lunchServing:'盛菜',homeworkSubmission:'作業繳交',homeworkGrading:'作業批改'};
const quotaLabels = {nap:'個人午休','lunch-music':'午餐點歌','lunch-first':'午餐自選先開動'};
const clockLabel = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit'});

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label,action,className) {
  const node = element('button',label,className);
  node.type = 'button';
  node.onclick = action;
  return node;
}

function timeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dayLabel.format(date) : String(value);
}

function displayDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : timeLabel(value);
}

function expiresLabel(item) {
  const expiresOn = item.semesterEndDate ?? item.expiresOn ?? item.validThrough;
  if (expiresOn) return '有效至 '+displayDate(expiresOn)+'（含當日）';
  if (item.expiresAt) return '有效至 '+timeLabel(Number(item.expiresAt)-1)+'（含當日）';
  return '購買當學期結束後失效';
}

function describeLimits(limits) {
  if (!limits) return '';
  return limits.note || '每日全班最多 '+limits.dailyClassLimit+' 人。';
}

function tag(text,state) {
  return element('span',text,'status '+state);
}

function actionDetails(item,expanded = false) {
  const details = element('details',null,'market-rules');
  details.open = expanded;
  details.append(element('summary','用卡規則'));
  if (item.description) details.append(element('p',item.description));
  if (item.application?.when) details.append(element('p',item.application.when));
  if (item.usageLimits) details.append(element('p',describeLimits(item.usageLimits)));
  if (item.application?.use?.type === 'day_pass') {
    details.append(element('p','首次實際使用後，當天放學前可依規則繼續使用。'));
  }
  return details;
}

function emptyRow(text) {
  return element('li',text,'empty');
}

export function createMarketView(root, seat, refreshBank, expireSession) {
  let revision = 0;
  let busy = false;
  let pending;
  let currentSection = 'catalog';
  let currentPage = 0;
  let catalogData = [];
  const metrics = element('dl',null,'market-metrics');
  for (const label of ['銀行可用餘額','目前等級','累計成長值','購買額度月份']) {
    const metric = element('div');
    metric.append(element('dt',label),element('dd','—'));
    metrics.append(metric);
  }
  const metricValues = metrics.querySelectorAll('dd');
  const message = element('p',null,'market-message');
  message.setAttribute('role','status');
  const catalog = element('div',null,'market-catalog');
  const pagination = element('nav',null,'market-pager controls');
  pagination.setAttribute('aria-label','獎勵卡分頁');
  const cards = element('div',null,'market-catalog');
  const usageSummary = element('div',null,'market-quota');
  const history = element('ul',null,'market-history');
  const depositHistory = element('ul',null,'market-history');
  const depositForm = element('form',null,'market-deposit-form');
  const depositAmount = element('input');
  depositAmount.type = 'number';
  depositAmount.required = true;
  depositAmount.min = '1';
  depositAmount.max = '99999';
  depositAmount.step = '1';
  const depositLabel = element('label','集點本存入金額（元）');
  depositLabel.append(depositAmount);
  const depositButton = element('button','送出存入申請','primary');
  depositButton.type = 'submit';
  depositForm.append(depositLabel,depositButton);
  const navigation = element('nav',null,'market-tabs controls');
  navigation.setAttribute('aria-label','森林市集');
  const refreshButton = button('更新市集',()=>perform(async()=>{},'已更新市集。'));
  const sections = new Map();
  for (const [key,label] of marketSections) {
    const panel = element('section',null,'market-section');
    panel.id = 'market-'+key;
    const heading = element('h3',label);
    heading.id = panel.id+'-title';
    panel.setAttribute('aria-labelledby',heading.id);
    panel.append(heading);
    const tab = button(label,()=>showSection(key));
    tab.setAttribute('aria-controls',panel.id);
    navigation.append(tab);
    sections.set(key,{tab,panel});
  }
  sections.get('catalog').panel.append(element('p','每月 1 日零時依臺北時間開始計算新額度，已購卡片可保留至原學期結束。','market-note'),catalog,pagination);
  sections.get('cards').panel.append(element('p','老師確認後，實際取得權益時才核銷。學期結束後，未使用的卡片會失效並留在紀錄。','market-note'),usageSummary,cards);
  sections.get('deposits').panel.append(element('p','老師核准後才入帳，並增加累計成長值。','market-note'),depositForm,depositHistory);
  sections.get('history').panel.append(history);
  const modal = element('dialog');
  modal.setAttribute('aria-labelledby','market-dialog-title');
  const modalTitle = element('h3');
  modalTitle.id = 'market-dialog-title';
  const modalText = element('p');
  const dialogForm = element('form');
  const dialogFields = element('div',null,'market-dialog-fields');
  const dialogError = element('p',null,'form-error');
  dialogError.setAttribute('role','alert');
  const confirm = element('button','確認','primary');
  confirm.type = 'submit';
  const cancel = button('取消',()=>modal.close());
  const dialogActions = element('div',null,'controls');
  dialogActions.append(cancel,confirm);
  dialogForm.append(dialogFields,dialogError,dialogActions);
  modal.append(modalTitle,modalText,dialogForm);
  root.append(metrics,navigation,refreshButton,message,...[...sections.values()].map(section=>section.panel),modal);
  showSection(currentSection);

  function showSection(key) {
    currentSection = key;
    for (const [name,{panel,tab}] of sections) {
      panel.hidden = name !== key;
      tab.setAttribute('aria-pressed',String(name === key));
    }
  }

  function openDialog(title,body,submitLabel,fields,submit) {
    if (busy) return;
    modalTitle.textContent = title;
    modalText.textContent = body;
    dialogError.textContent = '';
    dialogFields.replaceChildren(...fields);
    confirm.textContent = submitLabel;
    dialogForm.onsubmit = event => {
      event.preventDefault();
      if (!dialogForm.reportValidity()) return;
      submit();
    };
    modal.showModal();
  }

  function pageControls(showPage) {
    const pages = Math.max(1,Math.ceil(catalogData.length/pageSize));
    currentPage = Math.min(currentPage,pages-1);
    const previous = button('上一頁',()=>{currentPage--;showPage();pagination.querySelector('button:not(:disabled)')?.focus();});
    const next = button('下一頁',()=>{currentPage++;showPage();pagination.querySelector('button:not(:disabled)')?.focus();});
    previous.disabled = currentPage === 0;
    next.disabled = currentPage >= pages-1;
    pagination.hidden = pages <= 1;
    pagination.replaceChildren(previous,element('span','第 '+(currentPage+1)+'／'+pages+' 頁'),next);
  }

  function openPurchase(item,balance) {
    openDialog('購買 '+item.name,
      '本次扣款 '+money.format(item.price)+' 元，購買後餘額 '+money.format(balance-item.price)+' 元。',
      '確認購買',[],()=>{
        if (busy) return;
        const request = {productId:item.id,expectedPrice:item.price};
        const key = 'jg82-market-pending-'+seat+'-'+item.id;
        let saved = pending;
        try { saved = JSON.parse(sessionStorage.getItem(key)) ?? saved; } catch { /* Optional recovery cache. */ }
        request.requestKey = saved?.productId===item.id && saved.expectedPrice===item.price
          ? saved.requestKey : crypto.randomUUID();
        pending = request;
        try { sessionStorage.setItem(key,JSON.stringify(request)); } catch { /* The current request still works. */ }
        void perform(async ()=>{
          await jg82BankRequest('market-purchase',request);
          pending = null;
          try { sessionStorage.removeItem(key); } catch { /* Optional recovery cache. */ }
          modal.close();
          await refreshBank();
        },'已購買 '+item.name+'，可在「我的獎勵」查看。');
      });
  }

  function renderCatalog(balance) {
    const showPage = () => {
      pageControls(showPage);
      const first = currentPage*pageSize;
      catalog.replaceChildren(...catalogData.slice(first,first+pageSize).map(item=>{
        const card = element('article',null,'market-item');
        const header = element('header',null,'market-item-heading');
        header.append(element('h4',item.name),element('strong',money.format(item.price)+' 元','market-price'));
        const personalRemaining = Math.max(0,item.limit-item.studentBought);
        const limits = element('p','全班剩 '+item.remaining+'／'+item.monthlyStock+' 張');
        if (Number.isFinite(personalRemaining)) limits.append('　本人剩 '+personalRemaining+'／'+item.limit+' 張');
        const buy = button(item.unavailable || '購買 '+item.name,()=>openPurchase(item,balance),'primary');
        buy.disabled = Boolean(item.unavailable);
        card.append(header,element('p','Lv.'+item.minLevel+' 開放・'+item.category),limits,
          element('p',item.application?.label,'market-note'),actionDetails(item),buy);
        return card;
      }));
      if (!catalogData.length) catalog.append(element('p','目前沒有上架的獎勵卡。','empty'));
    };
    showPage();
  }

  function openRequest(item) {
    const input = element('input');
    input.type = 'date';
    input.required = true;
    input.min = schoolDate.format(new Date());
    const date = item.useDate ?? item.scheduledUseDate ?? item.scheduledDate;
    input.value = date && date >= input.min ? date : input.min;
    const expiresOn = item.semesterEndDate ?? item.expiresOn ?? item.validThrough;
    if (expiresOn) input.max = expiresOn;
    const label = element('label','預計使用日期');
    label.append(input);
    const fields = [label];
    const benefits = item.application?.use?.priorityFor ?? [];
    const select = element('select');
    if (benefits.length) {
      for (const id of benefits) {
        const option = element('option',benefitLabels[id]??id);
        option.value = id;
        select.append(option);
      }
      const name = element('label','本次要使用的權益');
      name.append(select);
      fields.push(name);
    }
    openDialog('申請使用 '+item.name,item.application?.when ?? '送出申請後，請等待老師確認。','送出申請',fields,()=>{
      void perform(async()=>{
        const data = {cardId:item.id,operation:'request',useDate:input.value};
        if (select.value) data.benefit = select.value;
        await jg82BankRequest('market-student-card',data);
        modal.close();
      },'已送出用卡申請。');
    });
  }

  function renderOwned(items) {
    cards.replaceChildren(...items.map(item=>{
      const card = element('article',null,'market-item');
      const header = element('header',null,'market-item-heading');
      const state = item.queueStatus ?? (item.activeToday ? 'active' : item.status);
      header.append(element('h4',item.name),tag(cardStatus[state]??state,state));
      card.append(header,element('p',expiresLabel(item),'market-note'));
      const useDate = item.useDate ?? item.scheduledUseDate ?? item.scheduledDate;
      if (useDate) card.append(element('p','預計使用 '+displayDate(useDate)));
      if (item.purchased) card.append(element('p','購買日 '+displayDate(item.purchased)));
      if (item.activeToday && item.activationEndsAt) {
        const time = clockLabel.format(new Date(item.activationEndsAt));
        card.append(element('p',item.canRequestAgain
          ? '一日卡已啟用，今日 '+time+' 前可再次依規則使用。'
          : '已啟用，預計 '+time+' 結束。'));
      }
      const reason = item.returnReason ?? item.decisionReason;
      if (reason) card.append(element('p','老師回覆　'+reason,'market-note'));
      if (item.application?.label) card.append(element('p',item.application.label));
      card.append(actionDetails(item));
      if (state === 'pending' || state === 'approved') {
        card.append(button('取消申請',()=>{
          openDialog('取消 '+item.name+' 的申請','取消後仍可在原效期內重新申請。','確認取消',[],()=>{
            void perform(async()=>{
              await jg82BankRequest('market-student-card',{cardId:item.id,operation:'cancel'});
              modal.close();
            },'已取消申請，卡片仍在「我的獎勵」。');
          });
        }));
      } else if (item.status === 'available' && item.termVerified!==false && item.application?.mode === 'on_site') {
        const output = element('div',null,'market-show-card');
        output.hidden = true;
        output.append(element('strong',item.name),element('p',seat+' 號｜'+(item.application?.label??'當場出示')),
          element('p',expiresLabel(item)));
        card.append(button('出示給老師',()=>{
          output.hidden = !output.hidden;
        }),output);
        if (item.application?.use?.priorityFor?.length) {
          card.append(button('申請使用',()=>openRequest(item),'primary'));
        }
      } else if ((item.status === 'available' && item.termVerified!==false) || item.canRequestAgain) {
        card.append(button(item.activeToday?'提出下一次使用':'申請使用',()=>openRequest(item),'primary'));
      }
      return card;
    }));
    if (!items.length) cards.append(element('p','目前沒有已購買的獎勵卡。','empty'));
  }

  function renderDepositHistory(requests) {
    depositHistory.replaceChildren(...requests.map(entry=>{
      const row = element('li',null,'market-history-row');
      row.append(element('span',timeLabel(entry.createdAt)),element('strong',money.format(entry.amount)+' 元'),
        tag(depositStatus[entry.status]??entry.status,entry.status));
      if (entry.returnReason) row.append(element('p','退回原因　'+entry.returnReason,'market-note'));
      return row;
    }));
    if (!requests.length) depositHistory.append(emptyRow('目前沒有集點本存入申請。'));
  }

  function renderUsage(usage) {
    const boxes = [];
    for (const [key,label] of Object.entries(quotaLabels)) {
      const quota = usage.quota?.[key];
      if (!quota) continue;
      const box = element('div');
      box.append(element('strong',label+'　今日剩 '+quota.remaining+'／'+quota.limit+' 人'));
      if (Number.isFinite(quota.studentRemaining) && key==='nap') {
        box.append(element('small','本人剩 '+quota.studentRemaining+' 次・影音探索剩 '+(quota.productRemaining?.['nap-video']??0)+' 人'));
      }
      boxes.push(box);
    }
    for (const [key,queue] of Object.entries(usage.priority??{})) {
      if (!queue.position) continue;
      const label = benefitLabels[key] ?? (key.startsWith('recitation--')?'背誦練習':'使用順位');
      const box = element('div');
      box.append(element('strong',label+'　目前第 '+queue.position+' 位'));
      boxes.push(box);
    }
    if (boxes.length && !usage.schoolDay) boxes.unshift(element('p','今日上課時間尚待老師確認。','market-note'));
    usageSummary.replaceChildren(...boxes);
  }

  async function refresh(current) {
    const [market,deposits,usage] = await Promise.all([
      jg82BankRequest('market-overview'),jg82BankRequest('market-deposits'),
      jg82BankRequest('market-usage').catch(error=>{
        if (error.code==='unknown-action') return {};
        throw error;
      }),
    ]);
    if (current !== revision) return;
    const {balance,level,month} = market;
    [money.format(balance)+' 元','Lv.'+level,money.format(market.growthPoints)+' 點',month].forEach((value,index)=>{
      metricValues[index].textContent = value;
    });
    catalogData = market.catalog;
    renderCatalog(balance);
    renderOwned(market.cards);
    renderUsage(usage);
    renderDepositHistory(deposits.requests);
    const names = new Map(market.catalog.map(item=>[item.id,item.name]));
    for (const card of market.cards) names.set(card.id,card.name);
    history.replaceChildren(...market.transactions.map(row=>{
      const entry = element('li',null,'market-history-row');
      entry.append(element('span',timeLabel(row.createdAt)),
        element('strong',row.name??names.get(row.cardId)??names.get(row.productId)??row.productId),
        element('span','−'+money.format(row.price)+' 元'));
      return entry;
    }));
    if (!market.transactions.length) history.append(emptyRow('目前沒有市集交易紀錄。'));
  }

  async function perform(task,notice='') {
    if (busy || root.hidden) return;
    busy = true;
    confirm.disabled = cancel.disabled = depositButton.disabled = refreshButton.disabled = true;
    const current = ++revision;
    try {
      await task();
      if (current!==revision) return;
      await refresh(current);
      if (current===revision) message.textContent = notice;
    } catch (error) {
      if (current===revision) {
        if (['pin-required','wrong-seat'].includes(error.code)) {
          expireSession(error.message);
        } else {
          (modal.open ? dialogError : message).textContent = error.message;
        }
      }
    } finally {
      confirm.disabled = cancel.disabled = depositButton.disabled = refreshButton.disabled = false;
      busy = false;
    }
  }

  modal.addEventListener('cancel',event=>{
    if (busy) event.preventDefault();
  });
  depositForm.onsubmit = event=>{
    event.preventDefault();
    if (busy || !depositForm.reportValidity()) return;
    const amount = depositAmount.valueAsNumber;
    const key = 'jg82-market-deposit-'+seat;
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem(key)); } catch { /* Optional recovery cache. */ }
    const request = {amount,requestKey:previous?.amount===amount?previous.requestKey:crypto.randomUUID()};
    try { sessionStorage.setItem(key,JSON.stringify(request)); } catch { /* The current request still works. */ }
    void perform(async ()=>{
      await jg82BankRequest('market-deposit-request',request);
      try { sessionStorage.removeItem(key); } catch { /* Optional recovery cache. */ }
      depositForm.reset();
    },'已送出存入申請。老師核准後才入帳並增加成長值。');
  };

  return {
    open(section) {
      if (sections.has(section)) showSection(section);
      root.hidden = false;
      return perform(()=>{});
    },
    clear() {
      ++revision;
      if (modal.open) modal.close();
      root.replaceChildren();
      root.hidden = true;
    },
  };
}
