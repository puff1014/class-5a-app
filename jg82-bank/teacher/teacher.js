import { JG82_INITIAL_PIN } from '../../lib/jg82-pin-policy.js';

const byId = id => document.getElementById(id);

function showMessage(id,message = '') {
  const node = byId(id);
  node.textContent = message;
  node.hidden = !message;
}

function startClock() {
  const timeZone = 'Asia/Taipei';
  const date = new Intl.DateTimeFormat('zh-TW',{timeZone,month:'long',day:'numeric',weekday:'long'});
  const isoDate = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const time = new Intl.DateTimeFormat('zh-TW',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const schoolDate = byId('school-date');
  const schoolClock = byId('school-clock');
  function tick() {
    const now = new Date();
    const localDate = isoDate.format(now);
    const [year,month] = localDate.split('-').map(Number);
    const academicYear = year - 1911 - (month < 8 ? 1 : 0);
    byId('academic-term').textContent = academicYear+' 學年度・'+(month >= 8 || month === 1 ? '上學期' : '下學期');
    schoolDate.textContent = date.format(now);
    schoolDate.dateTime = localDate;
    schoolClock.textContent = time.format(now);
    schoolClock.dateTime = schoolClock.textContent;
  }
  tick();
  setInterval(tick,1000);
}

const taipeiDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'});
const taipeiTime = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short',
});
const taipeiClock = new Intl.DateTimeFormat('zh-TW',{
  timeZone:'Asia/Taipei',timeStyle:'short',
});
const benefitLabels = {
  lunchServing:'盛菜',homeworkSubmission:'作業繳交',homeworkGrading:'作業批改',recitation:'背誦練習',
};
const teacherCardStatus = {
  available:'可使用',pending:'待審核',approved:'已核准・待使用',
  active:'使用中',used:'已使用',expired:'已失效','term-unverified':'待核對購買學期',
};
const schoolTimes = {
  morningStart:'晨光時間開始',morningEnd:'晨光時間結束',servingStart:'盛菜開始',
  lunchStart:'午餐開始',napStart:'午休開始',napEnd:'午休結束',
  assignmentAnnouncedAt:'公布作業',dismissal:'放學',
};

function marketElement(tag,text,className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function marketButton(label,action,className) {
  const node = marketElement('button',label,className);
  node.type = 'button';
  node.onclick = action;
  return node;
}

function marketLabel(text,control) {
  const label = marketElement('label',text);
  label.append(control);
  return label;
}

function marketSelect(name,choices,selected = '') {
  const select = marketElement('select');
  select.name = name;
  for (const [value,label] of choices) {
    const option = marketElement('option',label);
    option.value = value;
    select.append(option);
  }
  if (selected && choices.some(([value])=>value===selected)) select.value = selected;
  return select;
}

function requestTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? taipeiTime.format(date) : '';
}

function teacherTable(labels) {
  const table = marketElement('table',null,'teacher-review-table');
  const headings = table.createTHead().insertRow();
  for (const label of labels) {
    const cell = marketElement('th',label);
    cell.scope = 'col';
    headings.append(cell);
  }
  table.createTBody();
  return table;
}

function createTeacherMarket(request,studentLabel) {
  const root = byId('teacher-market');
  const workspace = byId('teacher-page');
  const status = byId('teacher-market-status');
  const cards = byId('teacher-market-cards');
  const deposits = byId('teacher-market-deposits');
  const overviewDeposits = byId('teacher-overview-deposits');
  const overviewSummary = byId('teacher-overview-summary');
  const overviewNote = byId('teacher-overview-note');
  const pendingButton = byId('teacher-overview-pending');
  const processedButton = byId('teacher-overview-processed');
  const display = byId('teacher-display');
  const displayStatus = byId('teacher-display-status');
  const displayCards = byId('teacher-display-cards');
  const catalogStock = byId('teacher-catalog-stock');
  const ledger = byId('teacher-market-ledger');
  const quota = byId('teacher-market-quota');
  const priority = byId('teacher-market-priority');
  const useDate = byId('teacher-market-date');
  const calendarForm = byId('teacher-market-calendar-form');
  const panels = {
    overview:byId('teacher-market-overview'),requests:byId('teacher-market-requests'),
    deposits:byId('teacher-market-deposit-panel'),catalog:byId('teacher-market-catalog'),
    calendar:byId('teacher-market-calendar-panel'),history:byId('teacher-market-history'),
  };
  const confirm = marketElement('dialog');
  confirm.setAttribute('aria-labelledby','teacher-market-confirm-title');
  const confirmTitle = marketElement('h3');
  confirmTitle.id = 'teacher-market-confirm-title';
  const confirmText = marketElement('p');
  const confirmForm = marketElement('form',null,'market-dialog-fields');
  const confirmFields = marketElement('div',null,'market-dialog-fields');
  const confirmError = marketElement('p',null,'form-error');
  confirmError.setAttribute('role','alert');
  const submitConfirmation = marketElement('button','確認','primary');
  submitConfirmation.type = 'submit';
  const dismissConfirmation = marketButton('取消',()=>confirm.close());
  const confirmActions = marketElement('div',null,'controls');
  confirmActions.append(dismissConfirmation,submitConfirmation);
  confirmForm.append(confirmFields,confirmError,confirmActions);
  confirm.append(confirmTitle,confirmText,confirmForm);
  root.append(confirm);
  let tab = 'overview';
  let revision = 0;
  let roster = new Map();
  let schoolDay;
  let working = false;
  let calendarState;
  let scheduleTarget;
  let overview;
  let displayRevision = 0;
  useDate.value = taipeiDate.format(new Date());

  const person = id=>roster.has(id)?studentLabel(roster.get(id)):(id==null?'未指定學生':id+' 號');
  const reloadCurrent = ()=>activate(tab);
  byId('teacher-market-refresh').onclick = reloadCurrent;
  useDate.onchange = reloadCurrent;
  const clickTab = key=>workspace.querySelector('[data-market-tab="'+key+'"]').click();
  byId('teacher-overview-deposit-link').onclick = ()=>clickTab('deposits');
  byId('teacher-overview-reward-link').onclick = ()=>{
    useDate.value = taipeiDate.format(new Date());
    clickTab('requests');
  };
  byId('teacher-overview-catalog-link').onclick = ()=>clickTab('catalog');
  byId('teacher-overview-pin-link').onclick = ()=>byId('teacher-pin-open').click();
  byId('teacher-close-display').onclick = ()=>display.close();
  byId('teacher-overview-display').onclick = async ()=>{
    const current = ++displayRevision;
    displayCards.replaceChildren();
    displayStatus.textContent = '讀取中…';
    display.showModal();
    try {
      const {items} = await request('market-teacher-catalog');
      if (!display.open || current!==displayRevision) return;
      displayStatus.textContent = items.length ? '' : '目前沒有上架商品。';
      displayCards.replaceChildren(...items.map(item=>{
        const tile = marketElement('article',null,'teacher-display-card');
        tile.append(marketElement('h3',item.name),marketElement('p',money(item.price)),
          marketElement('p','Lv.'+item.minLevel+' 開放・本月剩 '+item.remaining+' 張'));
        return tile;
      }));
    } catch (error) {
      if (display.open && current===displayRevision) displayStatus.textContent = error.message;
    }
  };

  function ask(title,text,fields,change) {
    if (working) return;
    confirmTitle.textContent = title;
    confirmText.textContent = text;
    confirmError.textContent = '';
    confirmFields.replaceChildren(...fields);
    confirmForm.onsubmit = async event=>{
      event.preventDefault();
      if (working || !confirmForm.reportValidity()) return;
      working = true;
      submitConfirmation.disabled = dismissConfirmation.disabled = true;
      try {
        await change(new FormData(confirmForm));
        confirm.close();
        await reloadCurrent();
        status.textContent = '已儲存。';
      } catch (error) {
        confirmError.textContent = error.message;
      } finally {
        working = false;
        submitConfirmation.disabled = dismissConfirmation.disabled = false;
      }
    };
    confirm.showModal();
  }
  confirm.addEventListener('cancel',event=>{if (working) event.preventDefault();});

  function depositReview(item,decision) {
    const title = person(item.studentId)+'　'+item.amount.toLocaleString('zh-TW')+' 元';
    const review = choice=>request('market-deposit-review',{requestId:item.id,decision:choice});
    const credit = '核准後會同時增加銀行餘額與累計成長值。';
    if (!decision) {
      const choice = marketSelect('decision',[['','請選擇'],['approved','核准存入'],['returned','退回存入']]);
      choice.required = true;
      ask('審核存入｜'+title,credit,[marketLabel('審核結果',choice)],form=>review(form.get('decision')));
      return;
    }
    const approved = decision==='approved';
    ask((approved?'核准存入':'退回存入')+'｜'+title,
      approved?credit:'請確認這筆存入申請需要退回。',[],()=>review(decision));
  }

  function renderDeposits(requests) {
    deposits.replaceChildren(...requests.map(item=>{
      const row = marketElement('li');
      const title = person(item.studentId)+'　'+item.amount.toLocaleString('zh-TW')+' 元';
      const controls = marketElement('div',null,'controls');
      for (const [decision,label] of [['approved','核准存入'],['returned','退回存入']]) {
        controls.append(marketButton(label,()=>depositReview(item,decision),decision==='approved'?'primary':null));
      }
      row.append(marketElement('strong',title),marketElement('p',requestTime(item.createdAt),'market-note'),controls);
      return row;
    }));
    if (!requests.length) deposits.append(marketElement('li','目前沒有待審核的存入申請。','empty'));
  }

  function money(amount) {
    return amount.toLocaleString('zh-TW')+' 元';
  }

  function depositStatus(status) {
    return {pending:'待審核',approved:'已存入',returned:'已退回'}[status]??'—';
  }

  function renderOverviewDeposits(requests,processed = false) {
    if (!requests.length) {
      overviewDeposits.replaceChildren(marketElement('p',
        processed?'目前沒有已處理的存入申請。':'目前沒有待審核的存入申請。','review-empty'));
      return;
    }
    const headings = marketElement('div',null,'review-grid review-grid-labels');
    headings.setAttribute('aria-hidden','true');
    headings.append(...['學生','申請日期','申請金額','狀態','審核'].map(label=>marketElement('span',label)));
    const rows = [headings];
    for (const item of requests) {
      const row = marketElement('div',null,'review-grid review-row');
      const student = roster.get(item.studentId);
      const identity = marketElement('span',null,'review-person');
      identity.append(marketElement('span',(student?.seat??item.studentId)+' 號'),
        marketElement('strong',student?.name??''));
      const date = item.createdAt ? taipeiDate.format(item.createdAt) : '—';
      const time = marketElement('time',date);
      if (item.createdAt) time.dateTime = date;
      const amount = marketElement('strong',item.amount.toLocaleString('zh-TW'),'review-amount');
      amount.append(marketElement('small',' 元'));
      const badge = marketElement('span',depositStatus(item.status),'request-status');
      badge.dataset.status = item.status;
      row.append(identity,time,amount,badge);
      if (item.status==='pending') {
        const review = marketButton('審核',()=>depositReview(item),'review-open');
        review.setAttribute('aria-label','審核 '+person(item.studentId)+' 的存入');
        row.append(review);
      } else {
        row.append(marketElement('span','—'));
      }
      rows.push(row);
    }
    overviewDeposits.replaceChildren(...rows);
  }

  function selectDepositView(processed) {
    pendingButton.setAttribute('aria-pressed',String(!processed));
    processedButton.setAttribute('aria-pressed',String(processed));
  }

  pendingButton.onclick = ()=>{
    revision++;
    selectDepositView(false);
    status.textContent = '';
    renderOverviewDeposits(overview.pendingDeposits);
  };
  processedButton.onclick = async ()=>{
    const current = ++revision;
    selectDepositView(true);
    overviewDeposits.replaceChildren(marketElement('p','讀取中…','empty'));
    try {
      const {processed} = await request('market-teacher-history',{depositsOnly:true});
      if (current===revision) renderOverviewDeposits(processed,true);
    } catch (error) {
      if (current===revision) overviewDeposits.replaceChildren(marketElement('p',error.message,'empty'));
    }
  };

  function renderOverview() {
    const {pendingDeposits,processedCount,balance,convertible,unusedRewards,pendingRewards} = overview;
    pendingButton.querySelector('span').textContent = pendingDeposits.length;
    processedButton.querySelector('span').textContent = processedCount;
    selectDepositView(false);
    renderOverviewDeposits(pendingDeposits);
    const rows = [
      ['銀行可用餘額',money(balance)],
      ['金銀幣可兌換金額',money(convertible)],
      ['尚未使用獎勵',unusedRewards+' 張'],
      ['待審核申請',pendingDeposits.length+pendingRewards+' 筆'],
    ];
    overviewSummary.replaceChildren(...rows.map(([label,value])=>{
      const box = marketElement('div',null,'trial-card');
      box.append(marketElement('dt',label),marketElement('dd',value));
      return box;
    }));
    overviewNote.textContent = '待審核獎勵 '+pendingRewards+' 筆';
  }

  function renderLedger({processed,purchases}) {
    const table = teacherTable(['學生','日期','項目','金額','狀態']);
    const entries = [
      ...processed.map(item=>({...item,name:'集點本存入',value:item.status==='approved'?money(item.amount):'—'})),
      ...purchases.map(item=>({...item,status:'purchased',value:'−'+money(item.price)})),
    ].sort((a,b)=>b.createdAt-a.createdAt).slice(0,30);
    for (const item of entries) {
      const row = table.tBodies[0].insertRow();
      const date = item.createdAt ? taipeiDate.format(item.createdAt) : '—';
      for (const value of [person(item.studentId),date,item.name,item.value,
        item.status==='purchased'?'已購買':depositStatus(item.status)]) {
        row.insertCell().textContent = value;
      }
    }
    ledger.replaceChildren(entries.length?table:marketElement('p','目前沒有存入或購卡紀錄。','empty'));
  }

  function renderCatalog({month,items}) {
    const table = teacherTable(['獎勵卡','分類','開放等級','價格','本月已售','本月剩餘']);
    for (const item of items) {
      const row = table.tBodies[0].insertRow();
      for (const value of [item.name,item.category,'Lv.'+item.minLevel,money(item.price),
        item.sold+' 張',item.remaining+'／'+item.monthlyStock+' 張']) {
        row.insertCell().textContent = value;
      }
    }
    catalogStock.replaceChildren(marketElement('p',month+' 庫存','market-note'),table);
  }

  const announce = byId('teacher-announced');
  announce.onclick = () => {
    if (!schoolDay?.isToday || schoolDay.date!==useDate.value || schoolDay.assignmentAnnouncedAt) return;
    const day=schoolDay.date;
    ask('確認今天已公布作業？','只會記錄今天的時間，供少寫、免寫作業卡申請。',[],async()=>{
      await request('market-announced',{date:day});
    });
  };

  function renderQuota(summary) {
    announce.hidden=!schoolDay?.isToday || Boolean(schoolDay.assignmentAnnouncedAt);
    quota.replaceChildren();
    if (!schoolDay) {
      quota.append(marketElement('p','這一天的上課時段尚待確認。','market-note'));
    }
    const labels = {nap:'個人午休', 'lunch-music':'午餐點歌','lunch-first':'午餐自選先開動'};
    for (const [id,label] of Object.entries(labels)) {
      const entry = summary?.[id];
      if (!entry) continue;
      const box = marketElement('div');
      const reserved = entry.reserved ?? entry.reservedCount ?? 0;
      const used = entry.used ?? entry.usedCount ?? 0;
      const limit = entry.limit ?? entry.dailyClassLimit ?? entry.capacity;
      const remaining = entry.remaining ?? Math.max(0,limit-reserved-used);
      box.append(marketElement('strong',label+'　剩餘 '+remaining+'／'+limit+' 人'),
        marketElement('small','已保留 '+reserved+'・已使用 '+used));
      if (Number.isFinite(entry.productRemaining?.['nap-video'])) {
        box.append(marketElement('small','影音探索剩 '+entry.productRemaining['nap-video']+' 人（含在個人午休名額）'));
      }
      quota.append(box);
    }
  }

  function recessChoices() {
    const periods = schoolDay?.recesses ?? schoolDay?.schedule?.recesses ?? [];
    return periods.map(({id,start,end,grading})=>[id,start+'–'+end+(grading?'・開放批改':'')]);
  }

  function cardActions(card) {
    const state = card.queueStatus ?? card.status;
    if (state==='pending') return [['approve','核准並保留席位'],['return','退回申請']];
    if (state==='approved') return [['use','確認實際使用'],['return','取消這次保留']];
    if (card.canRequestAgain) return [['request','登記下一次使用']];
    if (state==='available' && card.application?.mode==='on_site' && card.termVerified!==false) {
      return [['request','登記現場申請']];
    }
    return [];
  }

  function cardOperation(card,operation,label) {
    const data = {cardId:card.id,operation,useDate:card.scheduledDate??useDate.value};
    const fields = [];
    if (card.description) fields.push(marketElement('p',card.description,'market-note'));
    if (card.application?.when) fields.push(marketElement('p',card.application.when,'market-note'));
    const product = card.application?.productKey??card.productId;
    const benefits = card.application?.use?.priorityFor ?? ({
      'serving-first':['lunchServing'],'lunch-first-start':['lunchServing'],
    })[product] ?? [];
    const choices = benefits.filter(key=>benefitLabels[key]).map(key=>[key,benefitLabels[key]]);
    if (choices.length && operation!=='return') {
      fields.push(marketLabel('本次權益',marketSelect('benefit',choices,card.benefit)));
    }
    const periods = recessChoices();
    if ((product==='recitation-retry' || product==='priority-review')
      && operation!=='return') {
      const select = marketSelect('recessId',[['','請選擇'],...periods],card.recessId);
      select.required = product==='recitation-retry' || operation==='use';
      fields.push(marketLabel('下課時段',select));
    }
    const confirmation = marketElement('input');
    confirmation.type = 'checkbox';
    confirmation.name = 'contextConfirmed';
    confirmation.required = true;
    if (operation!=='return') {
      const confirmations = {
        use:'學生已實際取得這次權益，且目前符合卡片規則。',
        request:'已確認學生當場出示，並符合本次申請的條件。',
        approve:'已核對本次申請的使用日期、時段和卡片規則。',
      };
      const prompt = confirmations[operation];
      const line = marketLabel(prompt,confirmation);
      line.classList.add('market-grade-choice');
      fields.push(line);
    }
    ask(label+'｜'+card.name,
      operation==='use' ? '請在學生實際開始使用時確認。'
        : operation==='return' ? '退回未用申請會釋放保留的名額，卡片保留原有效期限。'
          : person(card.studentId)+'　預計使用 '+data.useDate,
      fields,form=>{
        for (const key of ['benefit','recessId']) {
          if (form.get(key)) data[key] = form.get(key);
          else if (card[key]) data[key] = card[key];
        }
        if (form.has('contextConfirmed')) data.contextConfirmed = true;
        return request('market-teacher-card',data);
      });
  }

  function renderCards(items) {
    const urgency = {pending:0,approved:1,active:2,available:3};
    const status = card=>card.queueStatus ?? (card.activeToday?'active':card.status);
    const ordered = [...items].sort((first,second)=>(urgency[status(first)]??4)-(urgency[status(second)]??4));
    cards.replaceChildren(...ordered.map(card=>{
      const row = marketElement('li');
      const heading = marketElement('div',null,'market-label-line');
      const state = card.queueStatus ?? (card.activeToday?'active':card.termVerified===false?'term-unverified':card.status);
      heading.append(marketElement('strong',person(card.studentId)+'　'+card.name),
        marketElement('span',teacherCardStatus[state]??state,'status '+state));
      row.append(heading);
      const dateText = card.scheduledDate ? '使用日 '+card.scheduledDate : '';
      const requested = requestTime(card.requestedAt);
      const order = card.benefit ? '權益 '+(benefitLabels[card.benefit]??card.benefit) : '';
      row.append(marketElement('p',[dateText,requested?'申請 '+requested:'',order].filter(Boolean).join('　'),'market-note'));
      if (card.description) {
        const details = marketElement('details',null,'market-rules');
        details.append(marketElement('summary','查閱用卡條件'),marketElement('p',card.description));
        if (card.application?.when) details.append(marketElement('p',card.application.when));
        row.append(details);
      } else if (card.application?.when) {
        row.append(marketElement('p',card.application.when,'market-note'));
      }
      if (card.semesterEndDate) row.append(marketElement('p','有效至 '+card.semesterEndDate,'market-note'));
      if (card.activeToday && Number.isFinite(card.activationEndsAt)) {
        const time = taipeiClock.format(card.activationEndsAt);
        row.append(marketElement('p',card.canRequestAgain
          ? '一日卡已啟用，今日 '+time+' 前可再次依規則使用。'
          : '已啟用，預計 '+time+' 結束。','market-note'));
      }
      const controls = marketElement('div',null,'controls');
      for (const [operation,label] of cardActions(card)) {
        controls.append(marketButton(label,()=>cardOperation(card,operation,label),operation==='return'?null:'primary'));
      }
      row.append(controls);
      return row;
    }));
    if (!items.length) cards.append(marketElement('li','這一天沒有待處理的獎勵卡。','empty'));
  }

  function queueOperation(benefit,operation,label,entry,recessId) {
    const data = {benefit,operation,useDate:useDate.value};
    const fields = [];
    const options = [...roster].map(([id,name])=>[id,name]);
    if (operation==='queue-regular' || operation.startsWith('recitation-') && operation!=='recitation-bell') {
      const people = marketSelect('studentId',[['','請選擇'],...options],entry?.studentId);
      people.required = true;
      fields.push(marketLabel('學生',people));
    }
    if (benefit==='recitation' || benefit==='homeworkSubmission' || benefit==='homeworkGrading') {
      const periods = marketSelect('recessId',[['','請選擇'],...recessChoices()],recessId??entry?.recessId);
      periods.required = benefit==='recitation';
      fields.push(marketLabel('下課時段',periods));
    }
    ask(label,benefitLabels[benefit]+'　'+data.useDate,fields,form=>{
      for (const key of ['studentId','recessId']) if (form.get(key)) data[key] = form.get(key);
      if (operation==='queue-complete' && entry?.studentId) data.studentId = entry.studentId;
      if (['queue-complete','recitation-complete','recitation-failed'].includes(operation)
        && entry?.turnId && data.studentId===entry.studentId) data.turnId = entry.turnId;
      data.contextConfirmed = true;
      return request('market-teacher-event',data);
    });
  }

  function renderPriority(queues) {
    const benefits = Object.entries(benefitLabels).filter(([key])=>key!=='recitation');
    const recesses = recessChoices();
    for (const [id,time] of recesses) benefits.push(['recitation','背誦練習 '+time,id]);
    if (!recesses.length) benefits.push(['recitation','背誦練習']);
    priority.replaceChildren(...benefits.map(([benefit,label,recessId])=>{
      const box = marketElement('article',null,'market-item');
      const key = recessId?'recitation--'+recessId:benefit;
      const queue = queues?.[key] ?? {};
      const current = queue.inProgress ?? queue.active;
      const waiting = queue.waiting ?? queue.entries ?? [];
      const name = entry=>person(entry?.studentId ?? entry?.id ?? entry);
      box.append(marketElement('h4',label),marketElement('p',current?'進行中　'+name(current):'目前無進行中的同學','market-note'));
      const list = marketElement('ol',null,'market-history');
      for (const entry of waiting) {
        list.append(marketElement('li',name(entry)+(entry.cardName?'　'+entry.cardName:'')+
          (entry.status==='approved'?'・已核准':'')));
      }
      if (waiting.length) box.append(list);
      const controls = marketElement('div',null,'controls');
      const choices = current && benefit!=='recitation' ? [['queue-complete','完成當次']] :
        !current ? [['queue-start-regular','開始下一位一般順位']] : [];
      if (benefit==='recitation') choices.push(
        ['recitation-failed','記錄未通過'],['recitation-complete','記錄背誦完成'],
        ['recitation-practiced','確認回座練習'],['recitation-bell','記錄上課鐘響'],
      );
      choices.push(['queue-regular','加入一般順位']);
      for (const [operation,text] of choices) {
        controls.append(marketButton(text,()=>queueOperation(benefit,operation,text,current,recessId)));
      }
      box.append(controls);
      return box;
    }));
  }

  function scheduleKey() {
    return calendarForm.elements.scheduleScope.value === 'override'
      ? {scope:'dateOverrides',key:calendarForm.elements.overrideDate.value}
      : {scope:'weekly',key:calendarForm.elements.weekday.value};
  }

  function addRecess(value={}) {
    const row = marketElement('div',null,'market-recess-entry');
    const id = marketElement('input');
    id.name = 'recessId';
    id.required = true;
    id.pattern = '[a-zA-Z0-9_\\-]{1,30}';
    const used = [...calendarForm.querySelectorAll('[name=recessId]')].map(field=>field.value);
    const availableId = Array.from({length:12},(_,index)=>'recess-'+(index+1)).find(key=>!used.includes(key));
    id.value = value.id??availableId??'';
    id.maxLength = 30;
    const start = marketElement('input');
    start.name = 'recessStart';
    start.type = 'time';
    start.required = true;
    start.value = value.start??'';
    const end = marketElement('input');
    end.name = 'recessEnd';
    end.type = 'time';
    end.required = true;
    end.value = value.end??'';
    const grading = marketElement('input');
    grading.type = 'checkbox';
    grading.name = 'recessGrading';
    grading.checked = value.grading===true;
    const checkbox = marketLabel('開放優先批改',grading);
    checkbox.className = 'market-grade-choice';
    row.append(marketLabel('時段代碼',id),marketLabel('開始',start),marketLabel('結束',end),
      checkbox,marketButton('移除',()=>row.remove()));
    byId('teacher-market-recesses').append(row);
  }

  function rememberSchedule() {
    if (!calendarState || !scheduleTarget?.key) return;
    const scope = calendarState[scheduleTarget.scope];
    const values = Object.fromEntries(Object.keys(schoolTimes).map(key=>[key,calendarForm.elements[key].value]));
    const recesses = [...calendarForm.querySelectorAll('.market-recess-entry')].map(row=>({
      id:row.querySelector('[name=recessId]').value.trim(),
      start:row.querySelector('[name=recessStart]').value,
      end:row.querySelector('[name=recessEnd]').value,
      grading:row.querySelector('[name=recessGrading]').checked,
    }));
    if (Object.values(values).some(Boolean) || recesses.length || scope[scheduleTarget.key]) {
      scope[scheduleTarget.key] = {...values,recesses};
    }
  }

  function displaySchedule() {
    if (!calendarState) return;
    scheduleTarget = scheduleKey();
    const {scope,key} = scheduleTarget;
    const override = scope==='dateOverrides';
    byId('teacher-market-week-label').hidden = override;
    byId('teacher-market-override-label').hidden = !override;
    byId('teacher-market-override-remove').hidden = !override || !key || !calendarState[scope][key];
    const day = calendarState[scope][key] ?? {};
    for (const field of Object.keys(schoolTimes)) calendarForm.elements[field].value = day[field]??'';
    byId('teacher-market-recesses').replaceChildren();
    (day.recesses??[]).forEach(addRecess);
    byId('teacher-market-calendar-times').inert = !key;
    byId('teacher-market-add-recess').disabled = !key;
  }

  function renderCalendar(calendar,terms) {
    calendarState = {
      revision:calendar.revision??0,weekly:structuredClone(calendar.weekly??{}),
      dateOverrides:structuredClone(calendar.dateOverrides??{}),
    };
    calendarForm.elements.schoolDates.value = (calendar.schoolDates??[]).join('\n');
    byId('teacher-market-calendar-times').replaceChildren(...Object.entries(schoolTimes).map(([key,label])=>{
      const input = marketElement('input');
      input.type = 'time';
      input.name = key;
      return marketLabel(label,input);
    }));
    displaySchedule();
    byId('teacher-market-terms').replaceChildren(...(terms.terms??[]).map(term=>{
      const form = marketElement('form');
      const input = marketElement('input');
      input.type = 'date';
      input.required = true;
      if (term.startDate) input.min = term.startDate;
      input.defaultValue = term.endDate??'';
      const label = (term.academicYear??terms.academicYear)+' 學年度・'+(term.semesterId==='S1'?'上學期':'下學期');
      const button = marketElement('button','儲存結束日','primary');
      button.type = 'submit';
      form.append(marketLabel(label,input),button);
      form.onsubmit = async event=>{
        event.preventDefault();
        button.disabled = true;
        try {
          const submitted = input.value;
          await request('market-terms-save',{semesterId:term.semesterId,endDate:submitted});
          input.defaultValue = submitted;
          status.textContent = label+'結束日已儲存。';
        } catch (error) {
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      };
      return form;
    }));
  }

  for (const field of ['scheduleScope','weekday','overrideDate']) {
    calendarForm.elements[field].onchange = ()=>{
      rememberSchedule();
      displaySchedule();
    };
  }
  byId('teacher-market-add-recess').onclick = ()=>addRecess();
  byId('teacher-market-override-remove').onclick = ()=>{
    delete calendarState.dateOverrides[scheduleTarget.key];
    displaySchedule();
  };
  calendarForm.onsubmit = async event=>{
    event.preventDefault();
    const submit = event.submitter;
    if (submit.disabled) return;
    rememberSchedule();
    const schoolDates = [...new Set(calendarForm.elements.schoolDates.value.trim().split(/\s+/).filter(Boolean))].sort();
    submit.disabled = true;
    try {
      const dateOverrides = Object.fromEntries(Object.entries(calendarState.dateOverrides)
        .filter(([date])=>schoolDates.includes(date)));
      const result = await request('market-calendar-save',{...calendarState,dateOverrides,schoolDates});
      calendarState.revision = result.revision;
      calendarState.dateOverrides = structuredClone(result.dateOverrides);
      status.textContent = '上課日與時間已儲存。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };

  const catalogCheck = byId('check-market-catalog');
  const catalogResult = byId('market-catalog-result');
  catalogCheck.onclick = async () => {
    if (working || catalogCheck.disabled || tab!=='catalog') return;
    const ticket = revision;
    catalogCheck.disabled = true;
    catalogResult.textContent = '核對中…';
    try {
      const audit = await request('market-audit');
      if (ticket!==revision) return;
      const matches = audit.fromCatalogVersion===audit.catalogVersion
        && !audit.conflicts.length && !audit.unknownProducts.length
        && audit.mapping.every(item=>item.operation==='unchanged');
      catalogResult.textContent = matches ? '目前使用的獎勵卡與正式版本一致。' : '目前的商品資料有差異，請核對。';
    } catch (error) {
      if (ticket===revision) catalogResult.textContent = error.message;
    } finally {
      catalogCheck.disabled = false;
    }
  };

  async function activate(key) {
    tab = key;
    const current = ++revision;
    const activePanel = panels[key];
    for (const [name,panel] of Object.entries(panels)) {
      panel.hidden = name!==key;
      workspace.querySelector('[data-market-tab="'+name+'"]').setAttribute('aria-pressed',String(name===key));
    }
    activePanel.inert = true;
    activePanel.setAttribute('aria-busy','true');
    status.textContent = '讀取中…';
    try {
      if (key==='overview') {
        pendingButton.disabled = processedButton.disabled = true;
        overviewDeposits.replaceChildren();
        overviewSummary.replaceChildren();
        overviewNote.textContent = '';
        const result = await request('market-teacher-overview');
        if (current!==revision) return;
        overview = result;
        renderOverview();
        pendingButton.disabled = processedButton.disabled = false;
      } else if (key==='requests') {
        if (!useDate.value) {
          status.textContent = '請選擇使用日期。';
          return;
        }
        const response = await request('market-teacher-queue',{useDate:useDate.value});
        if (current!==revision) return;
        schoolDay = response.schoolDay;
        renderQuota(response.quota);
        renderCards((response.cards??[]).filter(card=>!card.scheduledDate||card.scheduledDate===useDate.value));
        renderPriority(response.priority);
      } else if (key==='deposits') {
        const response = await request('market-deposit-queue');
        if (current!==revision) return;
        renderDeposits(response.requests??[]);
      } else if (key==='catalog') {
        catalogResult.textContent = '';
        const catalog = await request('market-teacher-catalog');
        if (current!==revision) return;
        renderCatalog(catalog);
      } else if (key==='history') {
        const history = await request('market-teacher-history');
        if (current!==revision) return;
        renderLedger(history);
      } else if (key==='calendar') {
        const [calendar,terms] = await Promise.all([request('market-calendar'),request('market-terms')]);
        if (current!==revision) return;
        renderCalendar(calendar,terms);
      }
      status.textContent = '';
    } catch (error) {
      if (current===revision) status.textContent = error.message;
    } finally {
      if (current===revision) {
        activePanel.inert = false;
        activePanel.removeAttribute('aria-busy');
      }
    }
  }

  return {
    get busy() {return working;},
    open(students,key) {
      roster = new Map(students.map(student=>[student.studentId,student]));
      root.hidden = false;
      return activate(key);
    },
    clear() {
      revision++;
      if (confirm.open) confirm.close();
      if (display.open) display.close();
      confirmTitle.textContent = confirmText.textContent = confirmError.textContent = '';
      confirmFields.replaceChildren();
      confirmForm.onsubmit = null;
      root.hidden = true;
      for (const button of workspace.querySelectorAll('button[data-market-tab]')) {
        button.setAttribute('aria-pressed','false');
      }
      roster.clear();
      catalogResult.textContent = '';
      cards.replaceChildren();
      deposits.replaceChildren();
      overviewDeposits.replaceChildren();
      overviewSummary.replaceChildren();
      overviewNote.textContent = '';
      pendingButton.querySelector('span').textContent = '';
      processedButton.querySelector('span').textContent = '';
      catalogStock.replaceChildren();
      ledger.replaceChildren();
      displayCards.replaceChildren();
      overview = null;
      priority.replaceChildren();
      announce.hidden = true;
      quota.replaceChildren();
      status.textContent = '';
    },
  };
}

async function startPinManagement() {
  const {loadTeacherPinRoster, loginTeacher, saveTeacherPin, logoutTeacher, teacherMarketRequest} = await import('../teacher-auth.js');
  const signin = byId('teacher-signin');
  const loginSection = byId('teacher-login');
  const logout = byId('teacher-logout');
  const page = byId('teacher-page');
  const dialog = byId('pin-dialog');
  const pinForm = byId('pin-form');
  const pinInput = pinForm.elements.pin;
  const save = pinForm.querySelector('[type="submit"]');
  const close = byId('close-pin');
  let selectedStudent = null;
  const marketTabs = [...page.querySelectorAll('button[data-market-tab]')];
  const defaultMarketTab = marketTabs.find(button=>button.dataset.marketTab==='overview');
  const pinButton = byId('teacher-pin-open');
  const pinPanel = byId('teacher-pin-settings');
  const settingsNav = byId('teacher-settings-nav');
  const settingsPin = byId('teacher-settings-pin');
  const title = byId('teacher-title');
  const market = createTeacherMarket(teacherMarketRequest,studentLabel);
  const {jg82BankRequest} = await import('../../src/jg82BankSession.js');
  const marketAvailability = jg82BankRequest('market-status').catch(()=>null);

  byId('pin-help').textContent = '學生可先用 '+JG82_INITIAL_PIN+' 查幣數。老師為該座號設定四位數個人 PIN 後，初始碼就會失效。';

  function studentLabel(student) {
    return student.name ? student.seat+' 號 '+student.name : student.seat+' 號';
  }

  function showPinSettings() {
    market.clear();
    page.dataset.section = 'settings';
    title.textContent = '系統設定';
    pinPanel.hidden = false;
    settingsNav.hidden = false;
    settingsPin.setAttribute('aria-pressed','true');
    pinButton.setAttribute('aria-pressed','true');
  }

  function showMarket(students,button) {
    const settings = button.dataset.marketTab==='calendar';
    page.dataset.section = {overview:'home',deposits:'savings',catalog:'shop',requests:'rewards',history:'ledger',calendar:'settings'}[button.dataset.marketTab];
    title.textContent = settings ? '系統設定' : button.textContent;
    pinPanel.hidden = true;
    settingsNav.hidden = !settings;
    settingsPin.setAttribute('aria-pressed','false');
    pinButton.setAttribute('aria-pressed',String(settings));
    void market.open(students,button.dataset.marketTab);
  }

  function setStudentStatus(node,configured) {
    node.textContent = configured ? '已設定' : '待設定';
    node.classList.toggle('pending',!configured);
  }

  function showPage(students, marketState) {
    const roster = byId('roster');
    const marketOpen = marketState?.open === true;
    roster.replaceChildren();
    loginSection.hidden = Boolean(students);
    page.hidden = logout.hidden = !students;
    pinButton.onclick = students ? ()=>{
      if (!market.busy) showPinSettings();
    } : null;
    settingsPin.onclick = pinButton.onclick;
    for (const button of marketTabs) {
      button.hidden = !students || !marketOpen;
      button.onclick = button.hidden ? null : ()=>{
        if (!market.busy) showMarket(students,button);
      };
    }
    if (!students) {
      market.clear();
      if (dialog.open) dialog.close();
      selectedStudent = null;
      pinForm.reset();
      byId('pin-title').textContent = '';
      showMessage('pin-error');
      showMessage('pin-result');
      pinPanel.hidden = true;
      settingsNav.hidden = true;
      pinButton.setAttribute('aria-pressed','false');
      return;
    }

    if (marketOpen) {
      market.clear();
      const {catalogVersion,kinds,monthlyStock} = marketState;
      const details = [];
      if (catalogVersion) details.push('商品版本 '+catalogVersion);
      if (Number.isFinite(kinds)) details.push(kinds+' 種獎勵卡');
      if (Number.isFinite(monthlyStock)) details.push('每月合計限售 '+monthlyStock+' 張');
      byId('teacher-market-catalog-version').textContent = details.join('・');
      showMarket(students,defaultMarketTab);
    } else showPinSettings();

    byId('empty-roster').hidden = students.length !== 0;
    for (const student of students) {
      const item = document.createElement('li');
      const identity = document.createElement('div');
      identity.className = 'settings-student';
      const label = document.createElement('strong');
      label.textContent = studentLabel(student);
      const status = document.createElement('span');
      status.className = 'student-state';
      const edit = document.createElement('button');
      edit.type = 'button';
      function update(configured) {
        setStudentStatus(status,configured);
        edit.textContent = configured ? '重設 PIN' : '設定 PIN';
        edit.setAttribute('aria-label',studentLabel(student)+' '+edit.textContent);
      }
      update(student.pinConfigured);
      edit.onclick = () => {
        selectedStudent = {student,update};
        pinForm.reset();
        showMessage('pin-error');
        showMessage('pin-result');
        byId('pin-title').textContent = edit.textContent+'｜'+studentLabel(student);
        dialog.showModal();
        pinInput.focus();
      };
      identity.append(label,status);
      item.append(identity,edit);
      roster.append(item);
    }
  }

  signin.onsubmit = async event => {
    event.preventDefault();
    const submit = event.submitter;
    if (submit.disabled) return;
    submit.disabled = true;
    showMessage('page-error');
    try {
      const students = await loginTeacher(signin.elements.email.value.trim(),signin.elements.password.value);
      showPage(students, await marketAvailability);
      title.focus();
    } catch (error) {
      showMessage('page-error',error.message);
    } finally {
      signin.elements.password.value = '';
      submit.disabled = false;
    }
  };
  logout.onclick = async () => {
    logout.disabled = true;
    showMessage('page-error');
    try {
      await logoutTeacher();
      showPage(null);
      signin.elements.email.focus();
    } catch {
      showMessage('page-error','登出未完成，請再試一次。');
    } finally {
      logout.disabled = false;
    }
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener('cancel',event=>{
    if (save.disabled) event.preventDefault();
  });
  dialog.addEventListener('close',()=>{
    selectedStudent = null;
    pinForm.reset();
  });
  pinForm.onsubmit = async event => {
    event.preventDefault();
    if (!selectedStudent || save.disabled) return;
    const {student,update} = selectedStudent;
    const pin = pinInput.value;
    save.disabled = pinInput.disabled = close.disabled = true;
    showMessage('pin-error');
    try {
      await saveTeacherPin(student,pin);
      update(true);
      dialog.close();
      showMessage('pin-result',studentLabel(student)+' 的新 PIN 已儲存。');
    } catch (error) {
      if (error.code === 'pin-required' || error.code === 'teacher-required') {
        dialog.close();
        showPage(null);
        showMessage('page-error','教師登入已失效，請重新登入。');
      } else {
        showMessage('pin-error',error.message);
      }
    } finally {
      pinInput.value = '';
      save.disabled = pinInput.disabled = close.disabled = false;
      if (dialog.open) pinInput.focus();
    }
  };

  async function restoreSession() {
    showMessage('page-error');
    try {
      const students = await loadTeacherPinRoster();
      showPage(students, Boolean(students) && await marketAvailability);
    } catch (error) {
      showPage(null);
      showMessage('page-error',error.message);
    }
  }
  window.addEventListener('pageshow',event=>{
    if (!event.persisted) return;
    page.hidden = true;
    void restoreSession();
  });
  await restoreSession();
}

startClock();
if (import.meta.env.VITE_JG82_BANK_SETUP === '1') {
  startPinManagement().catch(()=>showMessage('page-error','無法載入教師登入，請重新整理後再試。'));
} else {
  showMessage('page-error','教師 PIN 管理尚未開放。');
}
