import { settlementStatusLabel } from '../lib/jg82-settlement-display.js';
import { useState } from 'react';
import Jg82HeaderLinks from './Jg82HeaderLinks';
import Jg82Puzzle from './Jg82PuzzleBoard';
import Jg82Toolbar from './Jg82Toolbar';
import './jg82-candy.css';

function AccountMark({ teacher }) {
  return teacher ? (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 29V3H25V29" fill="#f7e3ca" stroke="#9d623e" strokeWidth="2" strokeLinejoin="round" />
      <path d="M7 3 20 7V26L7 29Z" fill="#ce9465" stroke="#885132" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="16.4" cy="17" r="1.4" fill="#6d4329" />
      <path d="M23 14h7m-3-3 3 3-3 3" fill="none" stroke="#a65152" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path fill="#e6ae36" stroke="#ad7524" strokeWidth="1.4" d="M18 4a8 8 0 1 1-4 14L5 27H2v-5l11-11A8 8 0 0 1 18 4Z" />
      <circle cx="20" cy="10" r="2.5" fill="#fff9de" stroke="#ad7524" />
    </svg>
  );
}

function AccountButton({ teacher, accountAction, className = "" }) {
  const accountLabel = teacher ? "登出教師模式" : "老師登入";
  return <button type="button" className={`jg82-account-icon ${className}`} onClick={accountAction} title={accountLabel} aria-label={accountLabel}><AccountMark teacher={teacher}/></button>;
}

function Header({ teacher, className, period, accountAction, appearance, setAppearance, switchDisabled, soundCheck }) {
  return (
    <header className="jg82-candy-header">
      <div className="jg82-candy-head-left">
        {soundCheck}
        <AccountButton teacher={teacher} accountAction={accountAction} className="jg82-candy-account"/>
        {teacher && <Jg82Puzzle.AppearanceSwitch appearance={appearance} select={setAppearance} disabled={switchDisabled} />}
      </div>
      <h1 className="jg82-candy-title">
        <span aria-hidden="true">🐼</span>{className}訂正作業表<span aria-hidden="true">🐻‍❄️</span>
      </h1>
      <div className="jg82-candy-head-right">
        {period}
        <Jg82HeaderLinks teacher={teacher} />
      </div>
      <Jg82Toolbar.Clock fullDate theme="candy" />
    </header>
  );
}

function NewDate({ day, start, end, busy, teacher, addDate }) {
  const [value, setValue] = useState(day);
  return (
    <div className="jg82-candy-new-date">
      <input type="date" aria-label={teacher ? '新增日期' : '目前日期'}
             value={value} min={start} max={end} readOnly={!teacher} disabled={busy}
             onChange={event => setValue(event.target.value)} />
      {teacher && (
        <button type="button" disabled={busy || !value || value < start || value > end}
                onClick={() => addDate(value)}>＋ 新增日期</button>
      )}
    </div>
  );
}

function Dates({ months, month, setMonth, dates, completedDates, day, selectDay,
                 start, end, teacher, busy, addDate, settlementStatuses = {} }) {
  return (
    <div className="jg82-candy-dates">
      <label htmlFor="jg82-candy-month">月份：</label>
      <select id="jg82-candy-month" value={month} onChange={event => setMonth(event.target.value)} disabled={busy}>
        {months.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <NewDate key={day} day={day} start={start} end={end} busy={busy} teacher={teacher} addDate={addDate} />
      <div role="group" className="jg82-candy-days" aria-label="本月日期">
        {[...dates].reverse().map(date => {
          const completed = teacher && completedDates.has(date);
          return (
            <button key={date} type="button"
                    data-jg82-settlement={settlementStatuses[date]}
                    aria-label={`${date} 日期標籤${completed ? '，全班已完成' : ''}${settlementStatuses[date] ? "，" + settlementStatusLabel[settlementStatuses[date]] : ""}`}
                    aria-current={date === day ? 'date' : undefined}
                    className={completed ? 'jg82-candy-day-completed' : undefined}
                    onClick={() => selectDay(date)}>
              {date.slice(8)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Actions({ title, teacher, busy, settled, ready, settlementStatus, pendingCount, hasAssignments, openBank, publish, openBroadcast, openSettings }) {
  const label = settled ? pendingCount ? `待補發（${pendingCount}人）` : '已發布' : '結算發布';
  const publishStyle = settled ? pendingCount ? 'jg82-candy-action-pending' : 'jg82-candy-action-status' : 'jg82-candy-action-publish';
  return (
    <div className="jg82-candy-titlebar">
      {title}
      <div className="jg82-candy-actions">
        <button type="button" className="jg82-candy-action-ledger" onClick={openBank} disabled={busy}>訂正存簿</button>
        {teacher ? (
          <>
            <button type="button" className={publishStyle} onClick={publish}
                    disabled={busy || !ready || !hasAssignments || (settled && !pendingCount)}>{label}</button>
            <button type="button" className="jg82-candy-action-broadcast" onClick={openBroadcast}>全域廣播</button>
            <button type="button" className="jg82-candy-action-report" onClick={() => openSettings(0)}>列印總表</button>
            <button type="button" className="jg82-candy-action-export" onClick={() => openSettings(2)}>匯出</button>
            <button type="button" className="jg82-candy-action-import" onClick={() => openSettings(3)}>匯入</button>
            <button type="button" className="jg82-candy-action-settings" onClick={() => openSettings(0)}>系統設定</button>
          </>
        ) : (
          <span role="status" className="jg82-candy-action-status">{settlementStatus ? settlementStatusLabel[settlementStatus] : '結算狀態同步中'}</span>
        )}
      </div>
    </div>
  );
}

function Tags({ teacher, tags, addTag, hasAssignment, hasDate, selectedDay, busy, canSetAll,
                setAll, addAssignment, focused, clearFocus, openTagSettings }) {
  return (
    <div className="jg82-candy-tags">
      {teacher && (
        <div className="jg82-candy-quick" role="group" aria-label="作業標籤">
          <strong>作業標籤</strong>
          {tags.map(name => (
            <button key={name} type="button" disabled={busy || !hasDate || hasAssignment(name)}
                    onClick={() => addTag(name)}>{name}</button>
          ))}
          <button type="button" className="jg82-candy-tag-settings" onClick={openTagSettings}
                  title="作業標籤管理" aria-label="作業標籤管理">⚙</button>
        </div>
      )}
      <div className="jg82-candy-bulk">
        {teacher && (
          <>
            <button type="button" className="jg82-candy-mark-all-missing" disabled={!canSetAll}
                    aria-label="全 ×，將本日全班作業設為未完成" onClick={() => setAll(false)}>全 ×</button>
            <button type="button" className="jg82-candy-mark-all-done" disabled={!canSetAll}
                    aria-label="全 ✓，將本日全班作業設為已完成" onClick={() => setAll(true)}>全 ✓</button>
          </>
        )}
        {focused && <button type="button" className="jg82-candy-clear-focus" onClick={clearFocus}>顯示全部學生</button>}
        {teacher && (
          <button type="button" className="jg82-candy-add-assignment" onClick={addAssignment}
                  disabled={busy || !selectedDay}>新增作業</button>
        )}
      </div>
    </div>
  );
}

export default { Header, Dates, Actions, Tags, AccountButton };
