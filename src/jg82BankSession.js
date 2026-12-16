import { JG82_INITIAL_PIN } from '../lib/jg82-pin-policy.js';

export const jg82BankEnabled = import.meta.env.VITE_JG82_BANK_ENABLED === '1';

const errors = {
  'invalid-sign-in':'座號或 PIN 有誤，請再核對。',
  'pin-required':'請先輸入學生 PIN。',
  'pin-setup-required':'初始 PIN '+JG82_INITIAL_PIN+' 尚未開通，請找老師設定新的 PIN。',
  'reserved-initial-pin':'請用與初始 PIN '+JG82_INITIAL_PIN+' 不同的四位數。',
  'teacher-required':'請以六甲教師帳號登入。',
  'wrong-seat':'目前登入座號與操作的學生不同。',
  'rate-limit':'嘗試次數已達上限，請稍後再試。',
  'insufficient-coins':'錢幣不足，請核對最新數量。',
  'pin-in-use':'這組 PIN 已由另一個座號使用。',
  'service-unavailable':'知識銀行服務暫未啟用。',
  'invalid-student-binding':'這個座號在正式名單中找不到相符的學生。',
  'market-not-open':'森林市集尚未開放。',
  'growth-unverified':'成長值尚未建立，請由老師確認。',
  'market-sold-out':'這張卡本月已售完。',
  'market-student-limit':'你已達這張卡的每月限購張數。',
  'market-insufficient-balance':'銀行可用餘額不足。',
  'market-level-locked':'你的成長等級尚未達到這張卡的開放等級。',
  'market-price-changed':'這張卡的價格已更新，請重新確認。',
  'market-card-status-changed':'這張卡的狀態已更新，請重新整理。',
  'market-daily-limit':'今天的用卡名額已滿。',
};

export async function jg82BankRequest(action, payload = {}, user = null) {
  const headers = {'Content-Type':'application/json'};
  if (user) headers.Authorization = 'Bearer '+await user.getIdToken();
  const response = await fetch('/api/jg82-bank',{
    method:'POST',headers,body:JSON.stringify({...payload,action}),cache:'no-store',
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) {
    const error = new Error(errors[data.error] ?? '操作未完成，請確認連線後再試。');
    error.code = data.error ?? 'request-failed';
    throw error;
  }
  return data;
}

let pendingLogin = null;
export async function ensureJg82Session(studentId) {
  const current = await jg82BankRequest('session').catch(()=>null);
  if (current?.studentId === studentId) return true;
  if (pendingLogin) return false;
  const seat = studentId.padStart(2,'0');
  pendingLogin = new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'max-width:min(440px,90vw);border:1px solid #b3c7b8;border-radius:12px;padding:24px;color:#194e3b;background:#fff;z-index:2147483647';
    dialog.setAttribute('aria-labelledby','jg82-pin-title');
    dialog.innerHTML = `<form style="display:grid;gap:12px;font:600 20px system-ui">
      <h2 id="jg82-pin-title" style="margin:0;font-size:24px">學生 PIN 驗證</h2>
      <label>四位數 PIN
        <input required type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4"
          autocomplete="off" style="display:block;width:100%;padding:8px;border:1px solid #78988a;border-radius:8px" />
      </label>
      <p role="alert" hidden></p>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" style="padding:8px 12px">取消</button>
        <button type="submit" style="background:#194e3b;color:white;padding:8px 12px;border-radius:8px">確認</button>
      </div></form>`;
    dialog.querySelector('h2').textContent = seat+' 號學生 PIN 驗證';
    const form = dialog.querySelector('form');
    const input = dialog.querySelector('input');
    const cancel = dialog.querySelector('[type=button]');
    const submit = dialog.querySelector('[type=submit]');
    const errorText = dialog.querySelector('[role=alert]');
    let verified = false;
    dialog.addEventListener('close',()=>{
      dialog.remove();
      pendingLogin = null;
      resolve(verified);
    },{once:true});
    dialog.addEventListener('cancel',event=>{if (submit.disabled) event.preventDefault();});
    cancel.onclick = () => dialog.close();
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = cancel.disabled = true;
      errorText.hidden = true;
      try {
        const session = await jg82BankRequest('login',{seat,pin:input.value});
        verified = session.studentId === studentId;
        if (verified) dialog.close();
        else {
          await clearJg82Session();
          throw new Error('座號與正式名單不符，請找老師協助。');
        }
      } catch (error) {
        errorText.textContent = error.message;
        errorText.hidden = false;
        input.select();
      } finally {
        submit.disabled = cancel.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
  return pendingLogin;
}

export async function clearJg82Session() {
  await jg82BankRequest('logout');
}
