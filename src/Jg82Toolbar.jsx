import { settlementStatusLabel } from '../lib/jg82-settlement-display.js';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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

const clockColors = {
  bears: ['#263747','#536578','#728da6','#459bc5','#6cb8dd','#acd6ed'],
  puzzle: ['#9562e3','#39c1a3','#efb12f','#e66b99','#4a9de6','#a88adf'],
  candy: ['#e99f40','#6aa9e9','#aa80df','#e98a55','#43b5c8','#c86fba'],
};

function PuzzleDigits({ time }) {
  const id = useId();
  const tiles = [
    ['M8 3H120V27 C120 31 124 32 128 28 C145 15 154 47 137 51 C130 53 126 48 120 49V75H8Q2 75 2 69V9Q2 3 8 3Z','#f1eaff','#d5c3f4','#ab92d5','#58428e'],
    ['M120 3H240V27 C240 31 236 32 232 28 C215 15 206 47 223 51 C230 53 234 48 240 49V75H120V49 C126 48 130 53 137 51 C154 47 145 15 128 28 C124 32 120 31 120 27Z','#e1f8ed','#b9e4d2','#91c5ad','#246f61'],
    ['M240 3H352Q358 3 358 9V69Q358 75 352 75H240V49 C234 48 230 53 223 51 C206 47 215 15 232 28 C236 32 240 31 240 27Z','#fff5d7','#f6dda7','#d8b976','#936516'],
  ];
  return <svg className="jg82-puzzle-clock-digits" viewBox="0 0 360 78" preserveAspectRatio="none" aria-hidden="true">
    <defs>{tiles.map(([,light,dark],i)=><linearGradient key={i} id={id+'-tile-'+i} x2="0" y2="1"><stop stopColor={light}/><stop offset="1" stopColor={dark}/></linearGradient>)}
      <filter id={id+'-shadow'} x="-5%" width="110%" y="-8%" height="120%"><feDropShadow dx="0" dy="1" stdDeviation=".6" floodColor="#66537b" floodOpacity=".16"/></filter>
    </defs>
    <g filter={'url(#'+id+'-shadow)'} strokeLinejoin="round" strokeWidth="1.6">{tiles.map(([d,,,stroke],i)=><path key={i} d={d} fill={'url(#'+id+'-tile-'+i+')'} stroke={stroke}/>)}</g>
    <g fontFamily="Arial Black,Arial,sans-serif" fontWeight="900" fontSize="64" textAnchor="middle" dominantBaseline="central">
      {time.split(':').map((pair,i)=><text key={i} x={60+i*120} y="39" textLength="89" lengthAdjust="spacingAndGlyphs" fill={tiles[i][4]}>{pair}</text>)}
    </g>
    <g fill="#45465c" stroke="#fff" strokeOpacity=".85" strokeWidth="1.6">{[120,240].flatMap(x=>[28,50].map(y=><circle key={x+'-'+y} cx={x} cy={y} r="5.2"/>))}</g>
  </svg>;
}

function Clock({ fullDate = false, theme = 'bears' }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const time = classroomTime.format(now);
  const seconds = Number(time.slice(-2));
  return (
    <div className="jg82-class-clock">
      <span>{(fullDate ? classroomFullDay : classroomDay).format(now)}</span>
      <time className="jg82-flow-clock" data-clock-theme={theme} dateTime={time} aria-label={time}>
        {theme === 'puzzle' ? <PuzzleDigits time={time}/> : <div className="jg82-flow-digits" aria-hidden="true">{[...time].map((digit,i)=><i key={i} className={digit === ':' ? 'colon' : undefined}>{digit}</i>)}</div>}
        <div className="jg82-second-rail" aria-hidden="true">{Array.from({length:60},(_,i)=><b key={i} data-lit={i<seconds} style={i<seconds ? {backgroundColor:clockColors[theme][Math.floor(i/10)]} : undefined}/>)}</div>
      </time>
    </div>
  );
}

function step(day, amount) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function Controls({months, month, setMonth, dates, day, start, end, selectDay,
                   teacher, busy, settled, hasDate, addDate, deleteDate, broadcast, manage, settlementStatuses = {}}) {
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
            <button key={date} type="button" data-jg82-settlement={settlementStatuses[date]} aria-label={`${date} 日期標籤${settlementStatuses[date] ? "，" + settlementStatusLabel[settlementStatuses[date]] : ""}`}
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
