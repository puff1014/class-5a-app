import {useEffect, useMemo, useState} from 'react';
import {doc, onSnapshot, setDoc} from 'firebase/firestore';
import {deadlineKey} from '../lib/jg82-deadline';

export function useDeadline(db, enabled, offline, teacher) {
  const ref = useMemo(() => enabled && db && !offline
    ? doc(db,'artifacts/class-5a-app/public/data/settings',deadlineKey) : null, [db,enabled,offline]);
  const [record,setRecord] = useState(null);
  const [trial,setTrial] = useState(null);
  useEffect(() => {
    if (!ref) return;
    return onSnapshot(ref, {includeMetadataChanges:true}, snapshot => {
      if (!snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache)
        setRecord({ref,rule:snapshot.data() ?? null});
    }, () => setRecord({ref,error:true}));
  }, [ref]);
  const ready = offline || (ref && record?.ref === ref && !record.error);
  return {
    ready, rule:offline ? trial : ready ? record.rule : null,
    async save(value) {
      if (!teacher || !ready) throw new Error('設定尚未同步');
      if (offline) setTrial(value);
      else await setDoc(ref,value);
    }
  };
}

export default function DeadlineEditor({settings,students,close}) {
  const {rule,ready,save} = settings;
  const [ids,setIds] = useState(rule?.ids ?? []);
  const [time,setTime] = useState(rule?.time ?? '');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date());

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const starts = Object.fromEntries(ids.map(id => [id,rule?.starts?.[id] ?? today]));
      await save({ids,time,starts});
      close();
    } catch {
      setError('未儲存，請確認教師登入及網路連線後再試。');
      setBusy(false);
    }
  }
  if (!ready) return <p>尚未取得截止時間設定，請確認網路連線。</p>;
  return <form onSubmit={submit}>
    <h3>作業截止時間</h3>
    <fieldset disabled={busy} className="grid gap-4 w-full">
      <div className="flex flex-wrap gap-4 items-center">
        <span>每天沿用，直到修改或取消</span>
        <label>截止時間　<input type="time" required={!!ids.length} value={time} onChange={e=>setTime(e.target.value)}/></label>
      </div>
      <div>適用學生（已選 {ids.length} 人）　<button type="button" onClick={()=>setIds([])}>取消全選</button></div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {students.map(s=>{
          const id=String(s.id), checked=ids.includes(id);
          return <label key={id} className={'flex gap-2 items-center rounded-lg border p-2 cursor-pointer '+(checked?'bg-teal-50 border-teal-600':'border-slate-200')}>
            <input type="checkbox" style={{minHeight:0,width:22,height:22,accentColor:'#176a63'}}
              checked={checked} onChange={()=>setIds(checked?ids.filter(i=>i!==id):[...ids,id])}/>
            {id} {s.name?.[0]}○{s.name?.slice(2)}
          </label>;
        })}
      </div>
      <p className="text-xl">{ids.length ? '以臺灣時間為準，截止當分鐘內完成為綠勾，超過為圓圈綠勾。' : '未選學生，儲存後停用截止時間。'}既有勾選不會自動改色。</p>
      <p className="text-xl">指定學生的新作業從紅叉開始，請逐項登記。全勾、全叉會略過這些學生。圓圈綠勾仍算準時完成。隔天起補交顯示黃勾。</p>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-3"><button type="submit">儲存設定</button>
        <button type="button" onClick={close}>取消</button></div>
    </fieldset>
  </form>;
}
