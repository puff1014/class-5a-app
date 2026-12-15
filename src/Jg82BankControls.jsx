import { useEffect, useRef, useState } from 'react';
import { jg82BankRequest } from './jg82BankSession.js';
import { JG82_INITIAL_PIN } from '../lib/jg82-pin-policy.js';

export default function Jg82BankControls({ students, auth, authMode }) {
  const dialog = useRef(null);
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const style = {background:'#ecf5ef',color:'#184d38',border:'1px solid #a5c6b5',borderRadius:8,padding:'7px 12px',fontWeight:700};
  useEffect(() => {
    if (authMode !== 'ADMIN' && dialog.current?.open) dialog.current.close();
  },[authMode]);

  async function savePin(event) {
    event.preventDefault();
    if (busy || !selected || !auth?.currentUser) return;
    const form = event.currentTarget;
    const pin = new FormData(form).get('pin');
    setBusy(true);
    setNotice('');
    try {
      await jg82BankRequest('set-pin',{seat:selected.padStart(2,'0'),studentId:selected,pin},auth.currentUser);
      form.reset();
      setSelected('');
      setNotice(selected.padStart(2,'0')+' 號的新 PIN 已儲存。');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8}}>
    <a href="/jg82-bank/" style={style}>知識銀行</a>
    {authMode === 'ADMIN' && <>
      <button type="button" style={style} onClick={()=>{setNotice('');dialog.current.showModal();}}>學生 PIN 管理</button>
      <dialog ref={dialog} aria-labelledby="jg82-manage-pins-title" onCancel={event=>{if(busy)event.preventDefault();}}
        style={{background:'white',color:'#184d38',padding:24,borderRadius:12,width:'min(560px,92vw)'}}>
        <form onSubmit={savePin} style={{display:'grid',gap:12}}>
          <h2 id="jg82-manage-pins-title" style={{fontSize:24,fontWeight:700}}>學生 PIN 管理</h2>
          <p>初始 PIN 為 {JG82_INITIAL_PIN}。學生首次登入前，請為該座號設定新的四位數 PIN。</p>
          <label>選擇座號
            <select required value={selected} onChange={event=>setSelected(event.target.value)}
              disabled={busy} style={{display:'block',width:'100%',border:'1px solid #a5c6b5',padding:8}}>
              <option value="">請選擇學生</option>
              {students.map(student=><option key={student.id} value={student.id}>{student.id.padStart(2,'0')} 號</option>)}
            </select>
          </label>
          <label>新四位數 PIN
            <input required name="pin" type="password" inputMode="numeric" autoComplete="new-password"
              pattern="[0-9]{4}" maxLength={4} disabled={busy}
              style={{display:'block',width:'100%',border:'1px solid #a5c6b5',padding:8}} />
          </label>
          <p role="status" hidden={!notice}>{notice}</p>
          <div style={{display:'flex',justifyContent:'flex-end',gap:8}}>
            <button type="button" style={style} disabled={busy} onClick={()=>dialog.current.close()}>關閉</button>
            <button type="submit" style={style} disabled={busy}>儲存 PIN</button>
          </div>
        </form>
      </dialog>
    </>}
  </div>;
}
