import {useEffect, useMemo, useState, useRef} from 'react';
import {settingsFingerprint,useCleanSettingsSync,useSettingsGuard} from './jg82SettingsGuard';
import {doc, onSnapshot, setDoc} from 'firebase/firestore';
import {createPortal} from 'react-dom';
import Jg82RewardGame from './Jg82RewardGame.jsx';
import {closingManager,previewClosing} from './jg82Closing2026.js';
import {DEFAULT_GAME_PRIZE, GAME_COIN_LABELS, GAME_COIN_LIMIT, parseGamePrize, parseGameSelection} from '../lib/jg82-game.js';
import {GAME_CATALOG, ANIMATION_CATALOG, getGameOption, getAnimationOption} from './jg82GameCatalog.js';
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
      // Update top-level fields, replacing the deadline matrix itself while
      // preserving independent game settings edited by another teacher tab.
      if (offline) setTrial(previous=>({...previous,...value}));
      else await setDoc(ref,value,{mergeFields:Object.keys(value)});
    }
  };
}

// Commit only when the user leaves the cell or presses Enter/Tab. This avoids
// moving the cursor or inserting an unwanted colon while they are typing.
function TimeInput({value,onCommit,label,allowUnlimited=true,onMove,onAdvance,register,onInvalid,onDraft,disabled=false}) {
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
    onDraft?.(false);
    return true;
  }
  return <input type="text" inputMode="numeric" aria-label={label} aria-invalid={invalid || undefined}
    className="jg82-time-input" placeholder="—" title={invalid?'請輸入有效時間，例如 830 或 1230':label}
    disabled={disabled} ref={register} value={display}
    onFocus={e=>e.target.select()} onChange={e=>{
      setDraft(e.target.value);
      const next=parseDeadlineInput(e.target.value,allowUnlimited);
      onInvalid?.(next===undefined);
      onDraft?.(next!==value);
    }}
    onBlur={commit} onKeyDown={e=>{
      if (e.key==='Escape') {setDraft(null);onInvalid?.(false);onDraft?.(false);e.stopPropagation();return;}
      if (allowUnlimited && e.key==='Delete' && (draft===null || e.currentTarget.selectionStart===0 && e.currentTarget.selectionEnd===display.length)) {
        e.preventDefault();setDraft(null);onInvalid?.(false);onDraft?.(false);onCommit('');return;
      }
      if(e.key==='Enter') {e.preventDefault();if(commit())onMove?.();}
      if(e.key==='Tab'){if(!commit()||onAdvance?.(e.shiftKey))e.preventDefault();}
    }} />;
}

// The single-click action waits briefly so a double-click can enter editing
// without first changing the saved status. All edits remain local until Save.
function MatrixCell({value,kind,label,onCommit,onCycle,onMove,onAdvance,register,onInvalid,onPending,onDraft}) {
  const [draft,setDraft]=useState(null);
  const [editing,setEditing]=useState(false);
  const timer=useRef(null);
  const input=useRef(null);
  const pendingCallback=useRef(onPending);
  pendingCallback.current=onPending;
  function cancelClick() {
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null;pendingCallback.current(false);}
  }
  useEffect(()=>()=>cancelClick(),[]);
  const display=draft??(value===unlimitedDeadline?'不限':value??'');
  const parsed=draft===null?value:parseDeadlineInput(draft);
  const invalid=parsed===undefined;
  function beginEdit(first) {
    cancelClick();setEditing(true);
    if(first!==undefined){setDraft(first);onDraft(true);onInvalid(parseDeadlineInput(first)===undefined);}
    else requestAnimationFrame(()=>input.current?.select());
  }
  function commit() {
    if(invalid)return false;
    if(draft!==null)onCommit(parsed);
    setDraft(null);setEditing(false);onInvalid(false);onDraft(false);return true;
  }
  return <input type="text" inputMode="numeric" className="jg82-time-input jg82-matrix-input" ref={el=>{input.current=el;register(el);}}
    aria-label={label} aria-invalid={invalid||undefined} data-editing={editing} readOnly={!editing} value={display} placeholder="—"
    title={label+'：'+(kind==='routine'?'常態':kind==='custom'?'今日自訂':kind==='unlimited'?'今日不限':'沒有常態限制')+'；單擊切換、雙擊修改'}
    onClick={e=>{
      if(editing)return;
      if(e.detail>1){cancelClick();return;}
      cancelClick();onPending(true);
      timer.current=setTimeout(()=>{timer.current=null;pendingCallback.current(false);onCycle();},350);
    }}
    onDoubleClick={e=>{e.preventDefault();beginEdit();}}
    onChange={e=>{setDraft(e.target.value);onDraft(true);onInvalid(parseDeadlineInput(e.target.value)===undefined);}}
    onBlur={()=>{if(editing)commit();}}
    onKeyDown={e=>{
      if(e.key==='Escape'&&(editing||timer.current!==null)){e.stopPropagation();cancelClick();setDraft(null);setEditing(false);onInvalid(false);onDraft(false);return;}
      if(e.key==='Delete'&&(!editing||e.currentTarget.selectionStart===0&&e.currentTarget.selectionEnd===display.length)){
        e.preventDefault();cancelClick();setEditing(false);setDraft(null);onInvalid(false);onDraft(false);onCommit('');return;
      }
      if(!editing){
        if(e.key==='Enter'||e.key==='F2'){e.preventDefault();beginEdit();}
        else if(e.key===' '){e.preventDefault();cancelClick();onCycle();}
        else if(/^[0-9０-９]$/.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();beginEdit(e.key);}
        return;
      }
      if(e.key==='Enter'){e.preventDefault();if(commit())onMove?.();}
      if(e.key==='Tab'){if(!commit()||onAdvance?.(e.shiftKey))e.preventDefault();}
    }}/>;
}

function nextMatrixStatus(kinds,batch) {
  if(kinds.length&&kinds.every(k=>k==='unlimited'))return '';
  if(kinds.length&&kinds.every(k=>k==='custom'))return unlimitedDeadline;
  return batch||unlimitedDeadline;
}

function deadlineFingerprint(ids,time,matrix) {
  return settingsFingerprint({ids:[...ids].sort(),time,matrix});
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
  const [pending,setPending]=useState({});
  const [revisions,setRevisions]=useState({});
  const inputs=useRef({});
  const [draftChanges,setDraftChanges]=useState({});
  const [baseline,setBaseline]=useState(()=>deadlineFingerprint(ids,time,matrix));
  const fingerprint=deadlineFingerprint(ids,time,matrix);
  const dirty=fingerprint!==baseline || Object.values(draftChanges).some(Boolean) || Object.values(pending).some(Boolean);
  const guard=useSettingsGuard(dirty,busy,close);
  const source={ids:rule?.ids??[],time:rule?.time??'',matrix:matrixTemporary(rule,today,studentIds)};
  useCleanSettingsSync(source,Boolean(ready),dirty,busy,value=>{
    setIds(value.ids);setTime(value.time);setMatrix(value.matrix);
    setBaseline(deadlineFingerprint(value.ids,value.time,value.matrix));
    setInvalid({});setDraftChanges({});
  });
  const draftChange=(key,value)=>setDraftChanges(prev=>({...prev,[key]:value}));

  const invalidChange=(key,value)=>setInvalid(prev=>({...prev,[key]:value}));
  function apply(targetIds,targetTasks,value,allTasks=false) {
    setMatrix(prev=>changeDeadlineMatrix(prev,targetIds,targetTasks,value,allTasks));
    // A bulk change intentionally replaces any uncommitted drafts in its range.
    const keys=[];
    roster.forEach((s,row)=>{if(targetIds.includes(String(s.id)))
      assignments.forEach((a,col)=>{if(allTasks||targetTasks.includes(a.id))keys.push(JSON.stringify([String(s.id),a.id]));});});
    setRevisions(prev=>({...prev,...Object.fromEntries(keys.map(key=>[key,(prev[key]??0)+1]))}));
    setInvalid(prev=>({...prev,...Object.fromEntries(keys.map(key=>[key,false]))}));
    setDraftChanges(prev=>({...prev,...Object.fromEntries(keys.map(key=>[key,false]))}));
  }
  const starts=Object.fromEntries(ids.map(id=>[id,rule?.starts?.[id]??today]));
  const draftRule={ids,time,starts,temporary:matrix};
  function cellKind(id,assignmentId){
    const override=deadlineOverride(draftRule,today,id,assignmentId);
    return override===unlimitedDeadline?'unlimited':override!==undefined?'custom':ids.includes(id)&&time?'routine':'none';
  }
  function cycle(targetIds,targetTasks,allTasks=false){
    const kinds=targetIds.flatMap(id=>targetTasks.map(task=>cellKind(id,task)));
    apply(targetIds,targetTasks,nextMatrixStatus(kinds,invalid.batch?'':batch),allTasks);
  }
  async function submit(event) {
    event.preventDefault();
    if(busy||!ready)return;
    if(homeworkDate(new Date())!==today){setError('日期已變更，請重新開啟設定。');return;}
    if(Object.values(pending).some(Boolean))return;
    if(Object.values(invalid).some(Boolean)||ids.length&&!parseDeadlineInput(time,false)){setError('請先修正時間格式。');return;}
    setBusy(true);setError('');
    try{
      const temporary=Object.keys(matrix.defaults).length||Object.keys(matrix.cells).length ? matrix : null;
      await save({ids,time,starts,temporary});
      setBaseline(fingerprint);guard.saved();
    }catch{setError('未儲存，請確認教師登入及網路連線後再試。');}
    finally{setBusy(false);}
  }
  if(!ready)return <p>尚未取得截止時間設定，請確認網路連線。</p>;
  return <form className="jg82-deadline-editor" onSubmit={submit}>
    <fieldset disabled={busy}>
      <div className="jg82-deadline-columns">
        <section className="jg82-deadline-routine">
          <h3>常態設定</h3>
          <p>每日沿用</p>
          <label>每日截止時間<TimeInput value={time} label="常態截止時間" allowUnlimited={false} onCommit={setTime} onInvalid={v=>invalidChange('routine',v)} onDraft={v=>draftChange('routine',v)}/></label>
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
          <p>單擊切換狀態｜雙擊修改時間（830、1230；0＝不限）｜Delete 恢復常態｜點座號、作業名稱可批次調整</p>
          <div className="jg82-deadline-matrix-scroll">
            <table className="jg82-deadline-matrix" style={{width:145+assignments.length*120}}><colgroup><col style={{width:145}}/>{assignments.map(a=><col key={a.id}/>)}</colgroup><thead><tr><th>座號／姓名</th>
              {assignments.map(a=><th key={a.id}><button type="button" className="jg82-matrix-heading" aria-label={'全班：'+a.assignmentName} title={a.assignmentName+'（點擊批次切換）'} onClick={()=>cycle(studentIds,[a.id])}>{a.assignmentName}</button></th>)}
            </tr></thead><tbody>
              {roster.map((s,row)=>{
                const id=String(s.id);
                return <tr key={id}><th><button type="button" className="jg82-matrix-heading" aria-label={id+'號全部作業'} title={id+'號 '+s.name+'（點擊批次切換）'} onClick={()=>cycle([id],assignmentIds,true)}>{id}號 <small>{s.name}</small></button></th>
                  {assignments.map((a,col)=>{
                    const override=deadlineOverride(draftRule,today,id,a.id);
                    const base=ids.includes(id)?time:'';
                    const value=override??base;
                    const kind=cellKind(id,a.id);
                    const key=JSON.stringify([id,a.id]);
                    return <td key={a.id}><div className="jg82-deadline-cell" data-kind={kind}>
                      <MatrixCell key={revisions[key]??0} value={value} kind={kind} label={id+'號 '+a.assignmentName+' 截止時間'} onCommit={v=>setMatrix(prev=>changeDeadlineMatrix(prev,[id],[a.id],v))} onCycle={()=>setMatrix(prev=>changeDeadlineMatrix(prev,[id],[a.id],nextMatrixStatus([cellKind(id,a.id)],invalid.batch?'':batch)))} onInvalid={v=>invalidChange(key,v)} onDraft={v=>draftChange(key,v)} onPending={v=>setPending(prev=>({...prev,[key]:v}))}
                        register={el=>{inputs.current[key]=el;}} onMove={()=>{if(roster[row+1])inputs.current[JSON.stringify([String(roster[row+1].id),a.id])]?.focus();}} onAdvance={back=>{const position=row*assignments.length+col+(back?-1:1);const nextStudent=roster[Math.floor(position/assignments.length)];const nextTask=assignments[position%assignments.length];const target=nextStudent&&nextTask&&inputs.current[JSON.stringify([String(nextStudent.id),nextTask.id])];if(target){target.focus();return true;}return false;}}/>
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
        <div className="jg82-deadline-actions"><button type="submit" className="jg82-management-primary" disabled={Object.values(invalid).some(Boolean)||Object.values(pending).some(Boolean)}>儲存設定</button><button type="button" onClick={guard.close}>取消</button></div>
      </div>
    </fieldset>
  </form>;
}

// Shared settings document, independently saved: no additional listener and
// no modification of the individual's daily deadline/temporary matrix.
function gameDraft(rule) {
  const current=parseGameSelection(rule?.gameReward);
  return {
    variant:current?.variant??'off',
    animation:current?.animation??'off',
    time:parseDeadlineInput(rule?.gameReward?.time,false)||'12:30',
    prizeInputs:Object.fromEntries(Object.entries(parseGamePrize(rule?.gameReward?.prize)??DEFAULT_GAME_PRIZE)
      .map(([coin,amount])=>[coin,String(amount)])),
  };
}

export function GameRewardEditor({settings,close,students}) {
  const {rule,ready,save}=settings;
  const source=gameDraft(rule);
  const [variant,setVariant]=useState(()=>source.variant);
  const [animation,setAnimation]=useState(()=>source.animation);
  const kind=getGameOption(variant)?.kind ?? 'off';
  const enabled=kind!=='off'||animation!=='off';
  const [time,setTime]=useState(()=>source.time);
  const [prizeInputs,setPrizeInputs]=useState(()=>source.prizeInputs);
  const [invalid,setInvalid]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [trial,setTrial]=useState(null);
  const trialButton=useRef(null);
  const closingPreviewRef=useRef(null);
  useEffect(()=>()=>{closingPreviewRef.current?.();},[]);
  const [timeDraft,setTimeDraft]=useState(false);
  const [baseline,setBaseline]=useState(()=>settingsFingerprint(source));
  const fingerprint=settingsFingerprint({variant,animation,time,prizeInputs});
  const dirty=fingerprint!==baseline || (enabled&&timeDraft);
  const guard=useSettingsGuard(dirty,saving||Boolean(trial),close);
  useCleanSettingsSync(source,Boolean(ready),dirty,saving||Boolean(trial),value=>{
    setVariant(value.variant);setAnimation(value.animation);setTime(value.time);setPrizeInputs(value.prizeInputs);
    setBaseline(settingsFingerprint(value));setInvalid(false);setTimeDraft(false);
  });
  const prize=parseGamePrize(Object.fromEntries(
    Object.entries(prizeInputs).map(([coin,value])=>[coin,/^\d+$/.test(value)?Number(value):NaN])
  ));
  const canSave=Boolean(prize&&(!enabled||!invalid&&parseDeadlineInput(time,false)));
  function selectVariant(id) {setVariant(id);if(id==='off'&&animation==='off'){setInvalid(false);setTimeDraft(false);}}
  function selectAnimation(id) {setAnimation(id);if(id==='off'&&variant==='off'){setInvalid(false);setTimeDraft(false);}}
  async function submit(event) {
    event.preventDefault();
    if(!ready||saving||!canSave)return;
    setSaving(true);setError('');
    try {
      await save({gameReward:{kind,time,prize,variant,animation}});
      const normalized=gameDraft({gameReward:{kind,time,prize,variant,animation}});
      // Preserve the just-saved draft even if its time is empty in off mode.
      normalized.time=time;
      setPrizeInputs(normalized.prizeInputs);
      setBaseline(settingsFingerprint(normalized));guard.saved();
    } catch {
      setError('未儲存，請確認教師登入及網路連線後再試。');
    } finally {setSaving(false);}
  }
  function trialOption(option,event) {
    trialButton.current=event.currentTarget;
    setTrial(option.kind==='animation'
      ? {kind:'animation',variant:'off',animation:option.id}
      : {kind:option.kind,variant:option.id,animation:'off',prize});
  }
  function trialClosing(event) {
    if (closingPreviewRef.current) return;
    trialButton.current=event.currentTarget;
    setTrial({kind:'closingPreview'});
    closingPreviewRef.current=previewClosing(()=>closingManager(students),()=>{
      closingPreviewRef.current=null;
      setTrial(null);
      requestAnimationFrame(()=>trialButton.current?.focus());
    });
  }
  function group(title,caption,category,options) {
    const video=category==='animation';
    return <section className="jg82-game-catalog-group" data-category={category} aria-label={title}>
      <div className="jg82-game-catalog-heading"><h3>{title}</h3><span>{caption}</span></div>
      <div className="jg82-game-catalog-grid" style={{'--catalog-columns':options.length+(video?1:0)}}>
        {options.map(option=><article className="jg82-game-card" key={option.id} data-id={option.id}
          data-selected={(video?animation:variant)===option.id}>
          <label>
            <img src={option.thumb} alt={option.title+'原始畫面'} loading="lazy" decoding="async"/>
            <span className="jg82-game-card-choice">
              <input type="radio" name={video?'jg82-video':'jg82-game'} value={option.id}
                checked={(video?animation:variant)===option.id}
                onChange={()=>video?selectAnimation(option.id):selectVariant(option.id)} aria-label={option.title}/>
              <span>{option.title}</span>
            </span>
            {!video&&<small>{option.version}</small>}
          </label>
          <button type="button" className="jg82-game-trial" onClick={event=>trialOption(option,event)}
            disabled={!video&&!prize} aria-label={option.title+(video?'試播':'試玩')}>
            ▶ {video?'試播':'試玩'}
          </button>
        </article>)}
        {video&&<article className="jg82-game-card" data-id="closing-2026">
          <img src="/jg82-year-end/preview.webp" alt="六甲跨年動畫原始畫面" loading="lazy" decoding="async"/>
          <div className="jg82-game-card-choice" style={{flex:1,whiteSpace:'normal'}}>六甲跨年動畫</div>
          <button type="button" className="jg82-game-trial" onClick={trialClosing} aria-label="六甲跨年動畫試播">▶ 試播</button>
        </article>}
      </div>
    </section>;
  }
  if(!ready)return <p>尚未取得遊戲獎勵設定。</p>;
  return <>
  <form className="jg82-deadline-editor jg82-game-settings jg82-game-catalog" aria-label="遊戲獎勵設定" onSubmit={submit}>
    <fieldset disabled={saving||Boolean(trial)}>
      <div className="jg82-game-catalog-settings">
        <strong>達標條件</strong>
        <label>全數綠勾截止 <TimeInput key={enabled?'enabled':'disabled'} value={time} label="遊戲截止時間"
          allowUnlimited={false} disabled={!enabled} onCommit={setTime} onInvalid={setInvalid} onDraft={setTimeDraft}/></label>
        <strong>過關獎勵</strong>
        <div className="jg82-game-catalog-prizes" role="group" aria-label="過關獎勵">
          {Object.entries(GAME_COIN_LABELS).map(([coin,label])=><label key={coin} data-coin={coin}>
            <span className="jg82-game-coin" aria-hidden="true">{label[0]}</span>{label}
            <input type="text" inputMode="numeric" value={prizeInputs[coin]} aria-label={label}
              aria-invalid={!/^\d+$/.test(prizeInputs[coin])||Number(prizeInputs[coin])>GAME_COIN_LIMIT||undefined}
              onChange={event=>setPrizeInputs(previous=>({...previous,[coin]:event.target.value}))}/>
          </label>)}
        </div>
        <span className="jg82-game-catalog-note">每日一次 · 試玩不入帳 · 僅過關獎勵</span>
      </div>
      {group('跳磚與旗杆','7 款｜6 秒','brick',GAME_CATALOG.filter(item=>item.kind==='brick'))}
      <div className="jg82-game-catalog-row">
        {group('搶救金幣','4 款｜5 秒','coin',GAME_CATALOG.filter(item=>item.kind==='coin'))}
        {group('正式動畫','4 款','animation',ANIMATION_CATALOG)}
      </div>
      <div className="jg82-game-catalog-footer">
        <div className="jg82-game-catalog-selection">
          <label><input type="radio" name="jg82-game" checked={variant==='off'} value="off"
            onChange={()=>selectVariant('off')}/>不啟用遊戲</label>
          <label><input type="radio" name="jg82-video" checked={animation==='off'} value="off"
            onChange={()=>selectAnimation('off')}/>不播放動畫</label>
          <span>遊戲：{getGameOption(variant)?.title||'關閉'}　｜　動畫：{getAnimationOption(animation)?.title||'關閉'}</span>
        </div>
        <div className="jg82-game-catalog-actions">
          <button type="button" onClick={()=>{setVariant('off');setAnimation('off');setInvalid(false);setTimeDraft(false);}}>清除選擇</button>
          <button type="submit" className="jg82-management-primary" disabled={!canSave}>儲存設定</button>
          <button type="button" onClick={guard.close}>取消</button>
        </div>
      </div>
      {error&&<p role="alert">{error}</p>}
    </fieldset>
  </form>
  {trial&&trial.kind!=='closingPreview'&&createPortal(
    <Jg82RewardGame preview award={{...trial,attemptId:'teacher-preview',label:'教師試玩'}}
      onDone={()=>{setTrial(null);requestAnimationFrame(()=>trialButton.current?.focus());}}/>,
    document.body
  )}
  </>;
}
