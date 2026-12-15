import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';

const classroomDay = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', month:'long', day:'numeric', weekday:'long',
});
const classroomTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone:'Asia/Taipei', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23',
});

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="jg82-class-clock">
      <span>{classroomDay.format(now)}</span>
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
                   teacher, busy, settled, hasDate, hasAssignments, pendingCount,
                   openBank, publish, addDate, deleteDate, broadcast, manage}) {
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
        <button className="jg82-tool-book" type="button" onClick={openBank}>訂正存簿</button>
        {teacher && <>
          <button className={settled && pendingCount ? 'jg82-tool-pending' : 'jg82-tool-publish'} type="button"
                  disabled={busy || !hasAssignments || (settled && !pendingCount)} onClick={publish}>
            {settled ? pendingCount ? `待補發（${pendingCount}人）` : '已發布' : '結算發布'}
          </button>
          <button className="jg82-tool-trash" type="button" aria-label="刪除日期" disabled={busy || !hasDate || settled} onClick={deleteDate}>
            <Trash2 aria-hidden="true" />
          </button>
        </>}
        <div className="jg82-toolbar-date">
          <button type="button" aria-label="前一天" disabled={busy || previous < start} onClick={() => selectDay(previous)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <time dateTime={day}>{day}</time>
          <button type="button" aria-label="後一天" disabled={busy || next > end} onClick={() => selectDay(next)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        {teacher && <button className="jg82-tool-plus" type="button" aria-label="新增日期" onClick={addDate}
                            disabled={busy || hasDate || day < start || day > end}><Plus aria-hidden="true" /></button>}
        <label className="jg82-tool-calendar" title="選擇日期">
          <CalendarDays aria-hidden="true" />
          <input type="date" aria-label="選擇日期" min={start} max={end} value={day} disabled={busy}
                 onChange={event => {
                   const chosen = event.target.value;
                   if (chosen && chosen >= start && chosen <= end) selectDay(chosen);
                 }} />
        </label>
        {teacher && <>
          <button className="jg82-tool-broadcast" type="button" onClick={broadcast}>廣播</button>
          <button className="jg82-open-management" type="button" onClick={manage}>教師管理</button>
        </>}
      </div>
    </div>
  );
}

export default { Clock, Controls };
