import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useCleanSettingsSync, useSettingsGuard } from './jg82SettingsGuard';

function isCutoffInSemester(date, start, end) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date >= end) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function readTrialCutoff(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// The term cutoff is independent of the current view and never stored with student records.
export function useJg82ExamCutoff({ db, isAuthReady, isOffline, enabled, teacher, academicYear, semester, start, end, fallback }) {
  const scope = academicYear + '-' + semester;
  const trialKey = 'jg82-trial-exam-cutoff-' + scope;
  const ref = useMemo(() => enabled && db && isAuthReady && !isOffline
    ? doc(db, 'artifacts/class-5a-app/public/data/settings', 'jg82-exam-' + scope)
    : null, [db, enabled, isAuthReady, isOffline, scope]);
  const [record, setRecord] = useState(null);
  const current = record?.scope === scope && record.source === (isOffline ? 'trial' : ref) ? record : null;

  useEffect(() => {
    if (!enabled) return;
    if (isOffline) {
      const receive = date => setRecord({ scope, source: 'trial', date, status: 'ready' });
      const syncTrial = event => {
        if (event.key === trialKey) receive(event.newValue);
        if (event.key === null) receive(readTrialCutoff(trialKey));
      };
      receive(readTrialCutoff(trialKey));
      window.addEventListener('storage', syncTrial);
      return () => window.removeEventListener('storage', syncTrial);
    }
    if (!ref) return;
    return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.hasPendingWrites) return;
      const status = snapshot.metadata.fromCache ? 'cached' : 'ready';
      setRecord({ scope, source: ref, date: snapshot.data()?.cutoffDate, status });
    }, () => setRecord({ scope, source: ref, date: null, status: 'error' }));
  }, [enabled, isOffline, ref, scope, trialKey]);

  const cutoff = enabled && isCutoffInSemester(current?.date, start, end) ? current.date : fallback;
  const status = current?.status ?? 'loading';

  async function save(date) {
    if (!enabled || !teacher || status !== 'ready' || !isCutoffInSemester(date, start, end)) {
      throw new Error('目前無法儲存這個分界日。');
    }
    if (isOffline) {
      localStorage.setItem(trialKey, date);
      setRecord({ scope, source: 'trial', date, status: 'ready' });
      return;
    }
    await setDoc(ref, { cutoffDate: date }, { merge: true });
  }

  return { cutoff, status, save };
}

export function Jg82ExamSettings({ cutoff, status, save, start, end }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const incoming = isCutoffInSemester(cutoff, start, end) ? cutoff : '';
  const [baseline, setBaseline] = useState(incoming);
  const date = draft ?? baseline;
  const dirty = date !== baseline;
  const guard = useSettingsGuard(dirty, saving);
  useCleanSettingsSync(incoming, status === 'ready', dirty, saving, value => {
    setBaseline(value);
    setDraft(null);
  });
  const valid = isCutoffInSemester(date, start, end);
  const max = new Date(end + 'T00:00:00Z');
  max.setUTCDate(max.getUTCDate() - 1);

  async function handleSave(event) {
    event.preventDefault();
    if (!valid || status !== 'ready' || saving) return;
    setSaving(true);
    setFeedback('');
    try {
      await save(date);
      setBaseline(date);
      setDraft(null);
      guard.saved();
    } catch {
      setFeedback('儲存失敗，請確認連線或教師權限後再試。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave}>
      <h3>段考統計設定</h3>
      <label htmlFor="jg82-exam-cutoff">第一次段考截止日</label>
      <input id="jg82-exam-cutoff" type="date" required value={date}
             min={start} max={max.toISOString().slice(0, 10)}
             disabled={saving || status !== 'ready'}
             onChange={event => { setDraft(event.target.value); setFeedback(''); }} />
      {valid && (
        <dl>
          <div><dt>第一次</dt><dd><time dateTime={start}>{start}</time> 至 <time dateTime={date}>{date}</time></dd></div>
          <div><dt>第二次</dt><dd>隔日起至 <time dateTime={end}>{end}</time></dd></div>
        </dl>
      )}
      {status === 'loading' && <p role="status">讀取段考統計設定中…</p>}
      {status === 'cached' && <p role="status">連線恢復後即可儲存設定。</p>}
      {status === 'error' && <p role="alert">無法讀取段考統計設定，請確認班級設定權限。</p>}
      <button type="submit" disabled={!valid || status !== 'ready' || saving}>{saving ? '儲存中…' : '儲存設定'}</button>
      {feedback && <p role="status">{feedback}</p>}
    </form>
  );
}
