import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ClipboardCheck, Megaphone, Send, Settings, Trash2 } from 'lucide-react';

const classroomDay = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', month:'long', day:'numeric', weekday:'long',
});
const classroomFullDay = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', year:'numeric', month:'long', day:'numeric', weekday:'long',
});
const classroomTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23',
});

function Clock({ fullDate = false }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="jg82-class-clock">
      <span>{(fullDate ? classroomFullDay : classroomDay).format(now)}</span>
      <time>{classroomTime.format(now)}</time>
    </div>
  );
}

function step(day, amount) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function Controls({months, month, setMonth, dates, day, start, end, selectDay,
                   teacher, busy, settled, hasDate, addDate, deleteDate, broadcast, manage}) {
  const dateTabs = useRef(null);
  useLayoutEffect(() => {
    const strip = dateTabs.current;
    const revealSelected = () => {
      const selected = strip.querySelector('[aria-current="date"]');
      if (!selected || strip.scrollWidth <= strip.clientWidth) return;
      const viewport = strip.getBoundingClientRect();
      const target = selected.getBoundingClientRect();
      if (target.left < viewport.left + 3) strip.scrollLeft += target.left - viewport.left - 3;
      if (target.right > viewport.right - 3) strip.scrollLeft += target.right - viewport.right + 3;
    };
    revealSelected();
    const observer = new ResizeObserver(revealSelected);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [dates, day]);

  const previous = step(day, -1);
  const next = step(day, 1);
  return (
    <div className="jg82-toolbar">
      <div className="jg82-toolbar-days">
        <select aria-label="月份" value={month} onChange={event => setMonth(event.target.value)} disabled={busy}>
          {months.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <div className="jg82-date-tabs" ref={dateTabs} role="group" aria-label="本月日期">
          {[...dates].reverse().map(date => (
            <button key={date} type="button" aria-label={`${date} 日期標籤`}
                    aria-current={date === day ? 'date' : undefined} onClick={() => selectDay(date)}>
              {date.slice(8)}
            </button>
          ))}
        </div>
      </div>
      <div className="jg82-toolbar-actions">
        {teacher && (
          <button className="jg82-tool-trash" type="button" aria-label="刪除日期" title="刪除日期" disabled={busy || !hasDate || settled} onClick={deleteDate}>
            <Trash2 aria-hidden="true" />
          </button>
        )}
        <div className="jg82-toolbar-date">
          <button type="button" aria-label="前一天" disabled={busy || previous < start} onClick={() => selectDay(previous)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <time dateTime={day}>{day}</time>
          <button type="button" aria-label="後一天" disabled={busy || next > end} onClick={() => selectDay(next)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        {teacher && <button className="jg82-tool-plus" type="button" aria-label="新增日期" title="新增日期" onClick={addDate}
                            disabled={busy || hasDate || day < start || day > end}><CalendarPlus aria-hidden="true" /></button>}
        <label className="jg82-tool-calendar" title="選擇日期">
          <CalendarDays aria-hidden="true" />
          <input type="date" aria-label="選擇日期" min={start} max={end} value={day} disabled={busy}
                 onChange={event => {
                   const chosen = event.target.value;
                   if (chosen && chosen >= start && chosen <= end) selectDay(chosen);
                 }} />
        </label>
        {teacher && <>
          <button className="jg82-tool-broadcast" type="button" aria-label="廣播" title="廣播" onClick={broadcast}>
            <Megaphone aria-hidden="true" />
          </button>
          <button className="jg82-open-management" type="button" aria-label="教師管理" title="教師管理" onClick={manage}>
            <Settings aria-hidden="true" />
          </button>
        </>}
      </div>
    </div>
  );
}

function WorkActions({ teacher, busy, settled, hasAssignments, pendingCount, openBank, publish }) {
  const publishLabel = settled ? pendingCount ? `待補發（${pendingCount}人）` : '已發布' : '結算發布';
  const adjustmentHint = settled ? '如需調整作業，請逐格修改。' : undefined;
  return (
    <div className="jg82-work-primary">
      <button className="jg82-tool-book" type="button" onClick={openBank} aria-label="訂正存簿" title="訂正存簿">
        <BookOpen aria-hidden="true" />
      </button>
      {teacher && (
        <span title={adjustmentHint ? `${publishLabel}。${adjustmentHint}` : publishLabel}>
          <button className={`jg82-tool-publish ${settled && pendingCount ? 'jg82-tool-pending' : ''}`} type="button"
                  disabled={busy || !hasAssignments || (settled && !pendingCount)} onClick={publish}
                  aria-label={publishLabel} aria-description={adjustmentHint}>
            <ClipboardCheck aria-hidden="true" />
            <Send className="jg82-send-mark" aria-hidden="true" />
            {settled && pendingCount > 0 && <span className="jg82-publish-count" aria-hidden="true">{pendingCount}</span>}
          </button>
        </span>
      )}
    </div>
  );
}

export default { Clock, Controls, WorkActions };
