import {useEffect, useMemo, useState, useRef} from 'react';
import {createPortal} from 'react-dom';
import {doc, onSnapshot, setDoc} from 'firebase/firestore';
import {deadlineKey,homeworkDate,parseDeadlineInput,deadlineOverride,matrixTemporary,changeDeadlineMatrix,unlimitedDeadline} from '../lib/jg82-deadline';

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

// Commit only when the user leaves the cell or presses Enter/Tab. This avoids
// moving the cursor or inserting an unwanted colon while they are typing.
function TimeInput({value,onCommit,label,allowUnlimited=true,onMove,onAdvance,register,onInvalid,disabled=false}) {
  const [draft,setDraft]=useState(null);
  const parsed=draft===null ? value : parseDeadlineInput(draft,allowUnlimited);
  const invalid=parsed===undefined;
  const display=draft ?? (value===unlimitedDeadline?'不限':value??'');
  function commit() {
    if (draft===null) return true;
    if (invalid) return false;
    onCommit(parsed);
    setDraft(null);
    onInvalid?.(false);
    return true;
  }
  return <input type="text" inputMode="numeric" aria-label={label} aria-invalid={invalid || undefined}
    className="jg82-time-input" placeholder="—" title={invalid?'請輸入有效時間，例如 830 或 1230':label}
    disabled={disabled} ref={register} value={display}
    onFocus={e=>e.target.select()} onChange={e=>{
      setDraft(e.target.value);
      onInvalid?.(parseDeadlineInput(e.target.value,allowUnlimited)===undefined);
    }}
    onBlur={commit} onKeyDown={e=>{
      if (e.key==='Escape') {setDraft(null);onInvalid?.(false);e.stopPropagation();return;}
      if (allowUnlimited && e.key==='Delete' && (draft===null || e.currentTarget.selectionStart===0 && e.currentTarget.selectionEnd===display.length)) {
        e.preventDefault();setDraft(null);onInvalid?.(false);onCommit('');return;
      }
      if(e.key==='Enter') {e.preventDefault();if(commit())onMove?.();}
      if(e.key==='Tab'){if(!commit()||onAdvance?.(e.shiftKey))e.preventDefault();}
    }} />;
}

function BatchMenu({label,menuLabel,onApply,batch,all=false}) {
  const [position,setPosition]=useState(null);
  const anchor=useRef(null);
  const popup=useRef(null);
  useEffect(()=>{
    if(!position)return;
    const close=event=>{
      if(event.type==='keydown'&&event.key!=='Escape')return;
      if(event.type==='pointerdown'&&(anchor.current?.contains(event.target)||popup.current?.contains(event.target)))return;
      setPosition(null);
    };
    document.addEventListener('pointerdown',close);
    document.addEventListener('keydown',close);
    window.addEventListener('resize',close);
    document.addEventListener('wheel',close,true);
    return ()=>{
      document.removeEventListener('pointerdown',close);
      document.removeEventListener('keydown',close);
      window.removeEventListener('resize',close);
      document.removeEventListener('wheel',close,true);
    };
  },[position]);
  return <div className="jg82-deadline-menu">
    <button className="jg82-deadline-menu-trigger" type="button" ref={anchor} title={menuLabel} aria-label={menuLabel} aria-expanded={!!position} onClick={()=>{
      if(position){setPosition(null);return;}
      const rect=anchor.current.getBoundingClientRect();
      setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-166)),top:Math.max(8,rect.bottom+124<=window.innerHeight?rect.bottom:rect.top-116)});
    }}>{label}<span aria-hidden="true"> ▾</span></button>
    {position&&createPortal(<div ref={popup} className="jg82-deadline-menu-options" style={position}>
      {[['套用 '+(batch===unlimitedDeadline?'不限':batch),batch],['不限',unlimitedDeadline],['恢復常態','']].map(([name,value],i)=>
        <button type="button" key={i} disabled={i===0&&!batch} onClick={()=>{onApply(value);setPosition(null);}}>{all&&i===0?'全部 '+name:name}</button>)}
    </div>,document.body)}
  </div>;
}

export default function DeadlineEditor({settings,students,assignments=[],close}) {
  const {rule,ready,save}=settings;
  const [today]=useState(()=>homeworkDate(new Date()));
  const roster=useMemo(()=>[...students].sort((a,b)=>Number(a.id)-Number(b.id)),[students]);
  const studentIds=roster.map(s=>String(s.id));
  const assignmentIds=assignments.map(a=>a.id);
  const [ids,setIds]=useState(rule?.ids??[]);
  const [time,setTime]=useState(rule?.time??'');
  const [batch,setBatch]=useState('12:30');
  const [matrix,setMatrix]=useState(()=>matrixTemporary(rule,today,studentIds));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [invalid,setInvalid]=useState({});
  const [revisions,setRevisions]=useState({});
  const inputs=useRef({});


  const invalidChange=(key,value)=>setInvalid(prev=>({...prev,[key]:value}));
  function apply(targetIds,targetTasks,value,allTasks=false) {
    setMatrix(prev=>changeDeadlineMatrix(prev,targetIds,targetTasks,value,allTasks));
    // A bulk change intentionally replaces any uncommitted drafts in its range.
    const keys=[];
    roster.forEach((s,row)=>{if(targetIds.includes(String(s.id)))
      assignments.forEach((a,col)=>{if(allTasks||targetTasks.includes(a.id))keys.push(JSON.stringify([String(s.id),a.id]));});});
    setRevisions(prev=>({...prev,...Object.fromEntries(keys.map(key=>[key,(prev[key]??0)+1]))}));
    setInvalid(prev=>({...prev,...Object.fromEntries(keys.map(key=>[key,false]))}));
  }
  const starts=Object.fromEntries(ids.map(id=>[id,rule?.starts?.[id]??today]));
  const draftRule={ids,time,starts,temporary:matrix};
  async function submit(event) {
    event.preventDefault();
    if(homeworkDate(new Date())!==today){setError('日期已變更，請重新開啟設定。');return;}
    if(Object.values(invalid).some(Boolean)||ids.length&&!parseDeadlineInput(time,false)){setError('請先修正時間格式。');return;}
    setBusy(true);setError('');
    try{
      const temporary=Object.keys(matrix.defaults).length||Object.keys(matrix.cells).length ? matrix : null;
      await save({ids,time,starts,temporary});close();
    }catch{setError('未儲存，請確認教師登入及網路連線後再試。');setBusy(false);}
  }
  if(!ready)return <p>尚未取得截止時間設定，請確認網路連線。</p>;
  return <form className="jg82-deadline-editor" onSubmit={submit}>
    <fieldset disabled={busy}>
      <div className="jg82-deadline-columns">
        <section className="jg82-deadline-routine">
          <h3>常態設定</h3>
          <p>每日沿用</p>
          <label>每日截止時間<TimeInput value={time} label="常態截止時間" allowUnlimited={false} onCommit={setTime} onInvalid={v=>invalidChange('routine',v)}/></label>
          <div className="jg82-deadline-line"><strong>學生（{ids.length}/{roster.length}）</strong>
            <div className="jg82-deadline-actions"><button type="button" onClick={()=>setIds(studentIds)}>全選</button><button type="button" onClick={()=>setIds([])}>清除</button></div></div>
          <div className="jg82-deadline-grid">{roster.map(s=>{
            const id=String(s.id),checked=ids.includes(id);
            return <label key={id} data-checked={checked} title={s.name}><input type="checkbox" checked={checked} onChange={()=>setIds(checked?ids.filter(i=>i!==id):[...ids,id])}/><span>{id}號</span></label>;
          })}</div>
          <hr/>
          <label>批次調整時間<TimeInput value={batch} label="批次調整時間" onCommit={setBatch} onInvalid={v=>invalidChange('batch',v)}/></label>
          <div className="jg82-deadline-batch-buttons"><button type="button" disabled={!batch||!!invalid.batch} onClick={()=>apply(studentIds,assignmentIds,batch,true)}>全班套用</button>
          <button type="button" onClick={()=>apply(studentIds,assignmentIds,unlimitedDeadline,true)}>全班不限</button>
          <button type="button" onClick={()=>{apply(studentIds,assignmentIds,'',true);setMatrix(matrixTemporary(null,today,studentIds));}}>清除今日調整</button></div>
        </section>
        <section className="jg82-deadline-today">
          <div className="jg82-deadline-line"><h3>今日全班作業截止時間表</h3><span>{today}</span></div>
          <p>直接輸入 830 或 1230；0＝不限。Delete 恢復常態。座號及作業名稱可批次調整。</p>
          <div className="jg82-deadline-matrix-scroll">
            <table className="jg82-deadline-matrix" style={{width:114+assignments.length*110}}><thead><tr><th>座號／姓名</th>
              {assignments.map(a=><th key={a.id}><BatchMenu label={a.assignmentName} menuLabel={'全班：'+a.assignmentName} batch={invalid.batch?'':batch} onApply={v=>apply(studentIds,[a.id],v)}/></th>)}
            </tr></thead><tbody>
              {roster.map((s,row)=>{
                const id=String(s.id);
                return <tr key={id}><th><BatchMenu label={<>{id}號 <small>{s.name}</small></>} menuLabel={id+'號全部作業'} batch={invalid.batch?'':batch} all onApply={v=>apply([id],assignmentIds,v,true)}/></th>
                  {assignments.map((a,col)=>{
                    const override=deadlineOverride(draftRule,today,id,a.id);
                    const base=ids.includes(id)?time:'';
                    const value=override??base;
                    const kind=override===unlimitedDeadline?'unlimited':override!==undefined?'custom':base?'routine':'none';
                    const key=JSON.stringify([id,a.id]);
                    return <td key={a.id}><div className="jg82-deadline-cell" data-kind={kind}>
                      <TimeInput key={revisions[key]??0} value={value} label={id+'號 '+a.assignmentName+' 截止時間'} onCommit={v=>setMatrix(prev=>changeDeadlineMatrix(prev,[id],[a.id],v))} onInvalid={v=>invalidChange(key,v)}
                        register={el=>{inputs.current[key]=el;}} onMove={()=>{if(roster[row+1])inputs.current[JSON.stringify([String(roster[row+1].id),a.id])]?.focus();}} onAdvance={back=>{const position=row*assignments.length+col+(back?-1:1);const nextStudent=roster[Math.floor(position/assignments.length)];const nextTask=assignments[position%assignments.length];const target=nextStudent&&nextTask&&inputs.current[JSON.stringify([String(nextStudent.id),nextTask.id])];if(target){target.focus();return true;}return false;}}/>
                      <BatchMenu label="⋯" menuLabel={id+'號 '+a.assignmentName+' 選項'} batch={invalid.batch?'':batch} onApply={v=>apply([id],[a.id],v)}/>
                    </div></td>;
                  })}
                </tr>;
              })}
            </tbody></table>
          </div>
          {!assignments.length&&<p>今天尚無作業；新增後會自動帶入。</p>}
          <div className="jg82-deadline-legend"><span data-kind="routine">常態時間</span><span data-kind="custom">今日自訂</span><span data-kind="unlimited">不限</span><span data-kind="none">— 無限制</span></div>
        </section>
      </div>
      <div className="jg82-deadline-footer"><p>今日設定隔日自動失效。圓圈綠勾仍算準時；既有勾選不會自動改色。</p>
        {error&&<p role="alert">{error}</p>}
        <div className="jg82-deadline-actions"><button type="submit" className="jg82-management-primary" disabled={Object.values(invalid).some(Boolean)}>儲存設定</button><button type="button" onClick={close}>取消</button></div>
      </div>
    </fieldset>
  </form>;
}
