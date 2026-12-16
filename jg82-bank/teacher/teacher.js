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
  let marketRevision = 0;
  const marketButton = byId('teacher-market-open');
  const marketPanel = byId('teacher-market');
  const marketCards = byId('teacher-market-cards');
  const marketDeposits = byId('teacher-market-deposits');
  const marketStatus = byId('teacher-market-status');
  marketButton.hidden = true;
  const {jg82BankRequest} = await import('../../src/jg82BankSession.js');
  void jg82BankRequest('market-status').then(({open})=>{marketButton.hidden=!open;}).catch(()=>{});

  byId('pin-help').textContent = '學生可先用 '+JG82_INITIAL_PIN+' 查幣數。老師為該座號設定四位數個人 PIN 後，初始碼就會失效。';

  function studentLabel(student) {
    return student.name ? student.seat+' 號 '+student.name : student.seat+' 號';
  }

  async function renderMarket(students,change) {
    marketPanel.hidden = false;
    const revision = ++marketRevision;
    try {
      if (change) await teacherMarketRequest(change.action,change.data);
      const [{cards},{requests}] = await Promise.all([
        teacherMarketRequest('market-teacher-queue'),teacherMarketRequest('market-deposit-queue'),
      ]);
      if (revision!==marketRevision) return;
      marketStatus.textContent = cards.length ? '' : '目前沒有待處理的卡片。';
      const roster = new Map(students.map(student=>[student.studentId,studentLabel(student)]));
      marketDeposits.replaceChildren(...requests.map(request=>{
        const row = document.createElement('li');
        const label = document.createElement('strong');
        label.textContent = (roster.get(request.studentId)??request.studentId+' 號')+'　'+request.amount.toLocaleString('zh-TW')+' 元';
        const actions = document.createElement('div');
        actions.className = 'settings-student-actions';
        for (const [decision,title] of [['approved','核准存入'],['returned','退回存入']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = title;
          button.onclick = ()=>{
            for (const item of actions.children) item.disabled = true;
            void renderMarket(students,{action:'market-deposit-review',data:{requestId:request.id,decision}})
              .finally(()=>{for (const item of actions.children) item.disabled = false;});
          };
          actions.append(button);
        }
        row.append(label,actions);
        return row;
      }));
      marketCards.replaceChildren(...cards.map(card=>{
        const row = document.createElement('li');
        const label = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = (roster.get(card.studentId)??card.studentId+' 號')+'　'+card.name;
        const timing = document.createElement('p');
        timing.textContent = card.application?.when ?? '';
        label.append(name,timing);
        const buttons = document.createElement('div');
        buttons.className = 'settings-student-actions';
        const actions = card.status==='pending' ? [['approve','核准'],['return','退回']] :
          card.status==='approved' ? [['use','確認已使用'],['return','退回']] : [['use','確認已使用']];
        for (const [operation,title] of actions) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = title;
          button.onclick = ()=>{
            for (const item of buttons.children) item.disabled = true;
            void renderMarket(students,{action:'market-teacher-card',data:{cardId:card.id,operation}})
              .finally(()=>{for (const item of buttons.children) item.disabled = false;});
          };
          buttons.append(button);
        }
        row.append(label,buttons);
        return row;
      }));
    } catch (error) {
      if (revision===marketRevision) marketStatus.textContent = error.message;
    }
  }

  function setStudentStatus(node,configured) {
    node.textContent = configured ? '已設定' : '待設定';
    node.classList.toggle('pending',!configured);
  }

  function showPage(students) {
    const roster = byId('roster');
    roster.replaceChildren();
    loginSection.hidden = Boolean(students);
    page.hidden = logout.hidden = !students;
    marketRevision++;
    marketPanel.hidden = true;
    marketCards.replaceChildren();
    marketDeposits.replaceChildren();
    marketButton.onclick = students ? ()=>renderMarket(students) : null;
    if (!students) return;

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
      showPage(students);
      byId('teacher-title').focus();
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
      showMessage('pin-result');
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

  try {
    showPage(await loadTeacherPinRoster());
  } catch (error) {
    showPage(null);
    showMessage('page-error',error.message);
  }
}

startClock();
if (import.meta.env.VITE_JG82_BANK_SETUP === '1') {
  startPinManagement().catch(()=>showMessage('page-error','無法載入教師登入，請重新整理後再試。'));
} else {
  showMessage('page-error','教師 PIN 管理尚未開放。');
}
