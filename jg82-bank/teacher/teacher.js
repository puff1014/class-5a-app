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
  const {loadTeacherPinRoster, loginTeacher, saveTeacherPin, logoutTeacher} = await import('../teacher-auth.js');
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

  byId('pin-help').textContent = '學生可先用 '+JG82_INITIAL_PIN+' 查幣數。老師為該座號設定四位數個人 PIN 後，初始碼就會失效。';

  function studentLabel(student) {
    return student.name ? student.seat+' 號 '+student.name : student.seat+' 號';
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
