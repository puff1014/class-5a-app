import {useEffect, useMemo, useState} from 'react';
import {doc, onSnapshot, setDoc} from 'firebase/firestore';
import {deadlineKey,homeworkDate} from '../lib/jg82-deadline';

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

function SeatPicker({students,ids,setIds,label}) {
  return <div className="jg82-deadline-seats">
    <div className="jg82-deadline-line"><strong>{label}（{ids.length}/{students.length}）</strong>
      <div className="jg82-deadline-actions">
        <button type="button" onClick={()=>setIds(students.map(s=>String(s.id)))}>全選</button>
        <button type="button" onClick={()=>setIds([])}>清除</button>
      </div>
    </div>
    <div className="jg82-deadline-grid">
      {students.map(s=>{
        const id=String(s.id), checked=ids.includes(id);
        return <label key={id} data-checked={checked} title={s.name}>
          <input type="checkbox" checked={checked} onChange={()=>setIds(checked?ids.filter(i=>i!==id):[...ids,id])}/>
          <span>{id}號</span>
        </label>;
      })}
    </div>
  </div>;
}

export default function DeadlineEditor({settings,students,assignments=[],close}) {
  const {rule,ready,save} = settings;
  const [today] = useState(()=>homeworkDate(new Date()));
  const existing = rule?.temporary?.date === today ? rule.temporary : null;
  const [ids,setIds] = useState(rule?.ids ?? []);
  const [time,setTime] = useState(rule?.time ?? '');
  const [custom,setCustom] = useState(Boolean(existing));
  const [todayIds,setTodayIds] = useState(existing?.ids ?? rule?.ids ?? []);
  const [todayTime,setTodayTime] = useState(existing?.time ?? rule?.time ?? '');
  const [scope,setScope] = useState(existing?.scope ?? 'all');
  const [taskIds,setTaskIds] = useState(existing?.assignmentIds ?? []);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const validTaskIds = taskIds.filter(id=>assignments.some(a=>a.id===id));

  async function submit(event) {
    event.preventDefault();
    if (homeworkDate(new Date()) !== today) {setError('日期已變更，請重新開啟設定。');return;}
    if (custom && scope==='selected' && !validTaskIds.length) {setError('請選擇至少一項今日作業。');return;}
    setBusy(true);
    try {
      const starts = Object.fromEntries(ids.map(id => [id,rule?.starts?.[id] ?? today]));
      const temporary = custom ? {date:today,ids:todayIds,time:todayTime,scope,
        assignmentIds:scope==='selected'?validTaskIds:[]} : null;
      await save({ids,time,starts,temporary});
      close();
    } catch {
      setError('未儲存，請確認教師登入及網路連線後再試。');
      setBusy(false);
    }
  }
  if (!ready) return <p>尚未取得截止時間設定，請確認網路連線。</p>;
  return <form className="jg82-deadline-editor" onSubmit={submit}>
    <fieldset disabled={busy}>
      <div className="jg82-deadline-columns">
        <section className="jg82-deadline-routine">
          <h3>常態設定</h3>
          <p>每天沿用，直到老師修改或取消</p>
          <label className="jg82-deadline-line"><strong>截止時間</strong><input type="time" required={!!ids.length} value={time} onChange={e=>setTime(e.target.value)}/></label>
          <SeatPicker students={students} ids={ids} setIds={setIds} label="指定學生"/>
          <p>未選任何學生，即停用常態截止時間。</p>
        </section>
        <section className="jg82-deadline-today">
          <div className="jg82-deadline-line"><h3>今日臨時調整</h3><span>{today}</span></div>
          <div className="jg82-deadline-switch">
            <button type="button" aria-pressed={!custom} onClick={()=>setCustom(false)}>沿用常態</button>
            <button type="button" aria-pressed={custom} onClick={()=>setCustom(true)}>今日自訂</button>
          </div>
          <div className="jg82-deadline-custom" aria-disabled={!custom}>
            <fieldset disabled={!custom}>
              <label className="jg82-deadline-line"><strong>今日截止時間</strong><input type="time" required={custom&&!!todayIds.length} value={todayTime} onChange={e=>setTodayTime(e.target.value)}/></label>
              <SeatPicker students={students} ids={todayIds} setIds={setTodayIds} label="今日指定學生"/>
              <div className="jg82-deadline-line">
                <strong>適用作業</strong>
                <div className="jg82-deadline-switch">
                  <button type="button" aria-pressed={scope==='all'} onClick={()=>setScope('all')}>今日全部</button>
                  <button type="button" aria-pressed={scope==='selected'} onClick={()=>setScope('selected')}>指定作業</button>
                </div>
              </div>
              <div className="jg82-deadline-tasks" aria-label="今日作業清單">
                {scope==='all' ? <span>包含今日後續新增的作業</span> : assignments.length ? assignments.map(a=><label key={a.id} data-checked={taskIds.includes(a.id)}>
                  <input type="checkbox" checked={taskIds.includes(a.id)} onChange={()=>setTaskIds(taskIds.includes(a.id)?taskIds.filter(id=>id!==a.id):[...taskIds,a.id])}/>{a.assignmentName}
                </label>) : <span>今天尚無作業，新增後會自動帶入。</span>}
              </div>
            </fieldset>
          </div>
          <p>今日自訂僅覆蓋選定作業；其餘沿用常態。明日自動恢復。</p>
        </section>
      </div>
      <div className="jg82-deadline-footer"><p>新作業一律紅叉；超過指定時間完成為圓圈綠勾，仍算準時。既有勾選不會自動改色。</p>
        {error && <p role="alert">{error}</p>}
        <div className="jg82-deadline-actions"><button type="submit" className="jg82-management-primary">儲存設定</button><button type="button" onClick={close}>取消</button></div>
      </div>
    </fieldset>
  </form>;
}
