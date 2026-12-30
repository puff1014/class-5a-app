import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SettingsGuardContext, settingsFingerprint, useCleanSettingsSync, useSettingsGuard } from './jg82SettingsGuard';
import { Jg82ExamSettings } from './Jg82ExamSettings';

const tabs = ['未完成總表', '作業標籤', '匯出資料', '匯入資料', '打卡匯入', '段考統計', '作業截止時間', '遊戲與動畫'];

function TagsEditor({ tags, save, close }) {
  const [draft, setDraft] = useState(() => tags.map((name, id) => ({name, id})));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [baseline, setBaseline] = useState(() => settingsFingerprint(tags));
  const dirty = settingsFingerprint(draft.map(tag => tag.name)) !== baseline;
  const guard = useSettingsGuard(dirty, saving, close);
  useCleanSettingsSync(tags, true, dirty, saving, names => {
    setDraft(names.map((name, id) => ({name, id})));
    setBaseline(settingsFingerprint(names));
  });
  async function saveDraft() {
    const names = draft.map(tag => tag.name.trim());
    if (names.some(name => !name) || new Set(names).size !== names.length) {
      setMessage('請填寫每個標籤，並確認名稱沒有重複。');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      await save(names);
      setDraft(items => items.map((tag,index) => ({...tag,name:names[index]})));
      setBaseline(settingsFingerprint(names));
      guard.saved();
    } catch {
      setMessage('標籤儲存失敗，請稍後再試。');
    } finally {
      setSaving(false);
    }
  }
  function reorder(index, nextIndex) {
    setDraft(items => {
      const arranged = [...items];
      const [item] = arranged.splice(index, 1);
      arranged.splice(nextIndex, 0, item);
      return arranged;
    });
  }
  return (
    <section>
      <h3>快速作業標籤管理</h3>
      <fieldset disabled={saving} className="jg82-tag-editor">
        <div className="jg82-tag-buttons">
          <button type="button" onClick={() => setDraft(items => [...items, {
            id: Math.max(-1, ...items.map(tag => tag.id)) + 1, name: '',
          }])}>新增標籤</button>
          <button type="button" className="jg82-management-primary" onClick={saveDraft}>儲存標籤</button>
          <button type="button" onClick={guard.close}>取消</button>
        </div>
        <div className="jg82-tag-grid">
          {draft.map((tag, index) => <div key={tag.id}>
            <input aria-label={`標籤 ${index + 1}`} value={tag.name} onChange={event => setDraft(items =>
              items.map(item => item.id === tag.id ? {...item, name:event.target.value} : item))} />
            <select aria-label={`標籤 ${index + 1} 順序`} value={index}
                    onChange={event => reorder(index, Number(event.target.value))}>
              {draft.map((item, position) => <option key={item.id} value={position}>{position + 1}</option>)}
            </select>
            <button type="button" aria-label={`移除標籤 ${index + 1}`}
                    onClick={() => setDraft(items => items.filter(item => item.id !== tag.id))}>×</button>
          </div>)}
        </div>
      </fieldset>
      {message && <p role="alert">{message}</p>}
      <div className="jg82-quick-tags" aria-label="標籤預覽">
        <strong>標籤預覽</strong>
        {draft.filter(tag => tag.name.trim()).map(tag => <span key={tag.id}>{tag.name}</span>)}
      </div>
    </section>
  );
}

export default function Jg82TeacherManagement({
  close, report, tags, onSaveTags, exportData, importData, sync, examSettings,
  deadline, gameRewardSettings, initialSection = 0, title = '教師管理', dateManagement,
}) {
  const [section, setSection] = useState(initialSection);
  const status = useRef({ dirty: false, busy: false });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const timer = useRef(null);
  const reportStatus = useCallback(next => {
    status.current = next;
    setBusy(next.busy);
  }, []);
  const clearFeedback = useCallback(() => {
    clearTimeout(timer.current);
    setFeedback('');
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const saved = useCallback(() => {
    clearTimeout(timer.current);
    setFeedback('✓ 已儲存');
    timer.current = setTimeout(() => setFeedback(''), 2500);
  }, []);
  const canLeave = useCallback(() => !status.current.busy &&
    (!status.current.dirty || window.confirm('尚有未儲存的變更。確定要捨棄變更嗎？')), []);
  const requestClose = useCallback(() => { if (canLeave()) close(); }, [canLeave, close]);
  function openSection(next) {
    if (next === section || !canLeave()) return;
    clearFeedback();
    setSection(next);
  }
  const guard = useMemo(() => ({ report: reportStatus, saved, close: requestClose }), [reportStatus, saved, requestClose]);
  return (
    <SettingsGuardContext.Provider value={guard}>
    <div className="jg82-dialog-backdrop">
      <section className="jg82-exam-dialog jg82-management-dialog" role="dialog" aria-modal="true" data-report={section === 0} data-deadline={section === 6}
               aria-labelledby="jg82-management-title" onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) requestClose(); }}>
        <header><h2 id="jg82-management-title">{title}</h2><span role="status" aria-live="polite" style={{marginLeft:"auto",minWidth:"7ch",textAlign:"right",fontSize:18,fontWeight:700,color:"#21636b",whiteSpace:"nowrap"}}>{feedback}</span><button type="button" onClick={requestClose} disabled={busy} autoFocus>關閉</button></header>
        <nav className="jg82-management-tabs" aria-label={`${title}功能`}>
          {tabs.slice(0, gameRewardSettings ? 8 : deadline ? 7 : 6).map((label, index) => <button key={label} type="button" aria-pressed={section === index}
                                              disabled={busy} onClick={() => openSection(index)}>{label}</button>)}
        </nav>
        <div className="jg82-management-body">
          <div hidden={section !== 0}><h3>未完成作業總表</h3>{report}{dateManagement}</div>
          {section === 1 && <TagsEditor tags={tags} save={onSaveTags} close={close} />}
          {section === 2 && <><h3>匯出資料</h3><button type="button" className="jg82-management-primary" onClick={exportData}>下載資料 JSON</button></>}
          {section === 3 && <><h3>匯入資料</h3><label>選擇 JSON 檔案 <input type="file" accept="application/json,.json" onChange={importData} /></label></>}
          {section === 4 && <><h3>從打卡系統匯入作業</h3><button type="button" className="jg82-management-primary" onClick={sync}>查詢可匯入作業</button></>}
          {section === 6 && deadline}
          {section === 7 && gameRewardSettings}
          {section === 5 && <Jg82ExamSettings {...examSettings} />}
        </div>
      </section>
    </div>
    </SettingsGuardContext.Provider>
  );
}
