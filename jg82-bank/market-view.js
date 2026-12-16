import { jg82BankRequest } from '../src/jg82BankSession.js';

const money = new Intl.NumberFormat('zh-TW');
const cardStatus = {available:'可使用',pending:'待審核',approved:'待使用',used:'已使用'};
const depositStatus = {pending:'待老師確認',approved:'已存入',returned:'已退回'};

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function describeLimits(limits) {
  if (!limits) return '';
  const personal = limits.dailyPerStudentLimit ? '，每人最多 '+limits.dailyPerStudentLimit+' 張' : '';
  return '每天全班最多使用 '+limits.dailyClassLimit+' 張'+personal+'。'+(limits.note??'');
}

export function createMarketView(root, seat, refreshBank) {
  let revision = 0;
  let busy = false;
  let pending;
  const summary = element('p');
  const message = element('p');
  message.setAttribute('role','status');
  const catalog = element('div',null,'market-catalog');
  const cards = element('div',null,'market-catalog');
  const history = element('ul',null,'market-history');
  const depositHistory = element('ul',null,'market-history');
  const depositForm = element('form',null,'controls');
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
  const refreshButton = element('button','更新市集');
  refreshButton.onclick = ()=>perform(async()=>{});
  const modal = element('dialog');
  const modalTitle = element('h3');
  const modalText = element('p');
  const confirm = element('button','確認購買','primary');
  const cancel = element('button','取消');
  cancel.onclick = ()=>modal.close();
  const dialogActions = element('div',null,'controls');
  dialogActions.append(cancel,confirm);
  modal.append(modalTitle,modalText,dialogActions);
  root.append(summary,refreshButton,message,element('h3','集點本存入'),depositForm,depositHistory,
    element('h3','獎勵卡'),catalog,element('h3','我的獎勵'),cards,
    element('h3','市集交易紀錄'),history,modal);

  async function refresh(current) {
    const [market,deposits] = await Promise.all([jg82BankRequest('market-overview'),jg82BankRequest('market-deposits')]);
    if (current !== revision) return;
    const {balance,level,month} = market;
    summary.textContent = '銀行可用餘額 '+money.format(balance)+' 元　｜　目前 Lv.'+level+
      '・成長值 '+money.format(market.growthPoints)+'　｜　'+month;
    depositHistory.replaceChildren(...deposits.requests.map(entry=>element('li',
      money.format(entry.amount)+' 元　'+depositStatus[entry.status])));
    const names = new Map(market.catalog.map(item=>[item.id,item.name]));
    for (const card of market.cards) names.set(card.id,card.name);
    catalog.replaceChildren(...market.catalog.map(item=>{
      const card = element('article',null,'market-item');
      card.append(element('h4',item.name),element('strong',money.format(item.price)+' 元'),
        element('p','Lv.'+item.minLevel+' 開放・'+item.category),
        element('p','本月全班剩 '+item.remaining+'／'+item.monthlyStock+' 張・每人限 '+item.limit+' 張'));
      const details = element('details');
      details.append(element('summary','查看用卡規則'),element('p',item.description),
        element('p',item.application.label+'。'+item.application.when));
      if (item.usageLimits) details.append(element('p',describeLimits(item.usageLimits)));
      card.append(details);
      const buy = element('button',item.unavailable || '購買 '+item.name,'primary');
      buy.disabled = Boolean(item.unavailable);
      buy.onclick = ()=>{
        if (busy) return;
        modalTitle.textContent = '購買 '+item.name;
        modalText.textContent = '本次扣款 '+money.format(item.price)+' 元，購買後餘額 '+money.format(balance-item.price)+' 元。';
        modal.showModal();
        confirm.onclick = async ()=>{
          if (busy) return;
          const request = {productId:item.id,expectedPrice:item.price};
          const key = 'jg82-market-pending-'+seat+'-'+item.id;
          let saved = pending;
          try { saved = JSON.parse(sessionStorage.getItem(key)) ?? saved; } catch {}
          if (saved?.productId === item.id && saved.expectedPrice === item.price) {
            request.requestKey = saved.requestKey;
          } else {
            request.requestKey = crypto.randomUUID();
          }
          pending = request;
          try { sessionStorage.setItem(key,JSON.stringify(request)); } catch {}
          await perform(async ()=>{
            await jg82BankRequest('market-purchase',request);
            pending = null;
            try { sessionStorage.removeItem(key); } catch {}
            modal.close();
            await refreshBank();
          },'已購買 '+item.name+'，可在「我的獎勵」查看。');
        };
      };
      card.append(buy);
      return card;
    }));
    cards.replaceChildren(...market.cards.map(item=>{
      const card = element('article',null,'market-item');
      card.append(element('h4',item.name),element('strong',cardStatus[item.status]??item.status),
        element('p',item.application?.label),element('p',item.application?.when));
      if (item.usageLimits) card.append(element('p',describeLimits(item.usageLimits)));
      if (item.status === 'pending' || (item.status === 'available' && item.application?.mode !== 'on_site')) {
        const request = element('button',item.status === 'pending'?'取消申請':'申請使用');
        request.onclick = ()=>perform(()=>jg82BankRequest('market-student-card',{
          cardId:item.id,operation:item.status==='pending'?'cancel':'request',
        }));
        card.append(request);
      }
      return card;
    }));
    if (!market.cards.length) cards.append(element('p','目前沒有已購買的獎勵卡。'));
    history.replaceChildren(...market.transactions.map(row=>element('li',
      new Date(row.createdAt).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'})+'　'+
      (names.get(row.cardId)??names.get(row.productId)??row.productId)+'　'+money.format(row.price)+' 元')));
    if (!market.transactions.length) history.append(element('li','目前沒有市集交易紀錄。'));
  }

  async function perform(task,notice='') {
    if (busy || root.hidden) return;
    busy = true;
    confirm.disabled = true;
    depositButton.disabled = true;
    const current = ++revision;
    try {
      await task();
      await refresh(current);
      if (current===revision) message.textContent = notice;
    } catch (error) {
      if (current===revision) message.textContent = error.message;
    } finally {
      confirm.disabled = false;
      depositButton.disabled = false;
      busy = false;
    }
  }

  depositForm.onsubmit = event=>{
    event.preventDefault();
    if (busy || !depositForm.reportValidity()) return;
    const amount = depositAmount.valueAsNumber;
    const key = 'jg82-market-deposit-'+seat;
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem(key)); } catch {}
    const request = {amount,requestKey:previous?.amount===amount?previous.requestKey:crypto.randomUUID()};
    try { sessionStorage.setItem(key,JSON.stringify(request)); } catch {}
    void perform(async ()=>{
      await jg82BankRequest('market-deposit-request',request);
      try { sessionStorage.removeItem(key); } catch {}
      depositForm.reset();
    },'已送出存入申請。老師核准後才入帳並增加成長值。');
  };

  return {
    open() {root.hidden = false;return perform(()=>{});},
    clear() {
      ++revision;
      if (modal.open) modal.close();
      root.replaceChildren();
      root.hidden = true;
    },
  };
}
