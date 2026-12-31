import { dailyHomeworkReward, paidHomeworkReward } from '../lib/jg82-homework-reward';
import { pendingHomeworkCount, settlementDisplayStatus, settlementStatusLabel } from '../lib/jg82-settlement-display.js';
import DeadlineEditor, {GameRewardEditor,useDeadline} from './Jg82Deadline';
import Jg82RewardGame from './Jg82RewardGame.jsx';
import { closingEligibility, closingManager, prepareClosing } from './jg82Closing2026.js';
import Jg82SoundCheck from './Jg82SoundCheck.jsx';
import {bulkCell,completion,homeworkDate,historicalTeacherCell,todayTeacherCell} from '../lib/jg82-deadline';
import { jg82DefaultStudents } from '../lib/jg82-default-students.js';
import { academicYears as ACADEMIC_YEARS, getAnnouncementsCollection, getInitialAcademicYear, isJg82Emulator, isJg83, jg82PreviewFirebaseConfig, isJg83Preview, isTeacher, jg83FirebaseConfig } from './siteConfig';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import Jg82Puzzle from './Jg82PuzzleBoard';
import { useJg82ExamCutoff } from './Jg82ExamSettings';
import Jg82TeacherManagement from './Jg82TeacherManagement';
import Jg82Candy from './Jg82Candy';
import Jg82Ledger from './Jg82Ledger';
import Jg82Toolbar from './Jg82Toolbar';
import { Jg82BroadcastEditor, Jg82BroadcastNotice, legacyBroadcastSettings } from './Jg82Broadcast';
import { jgFeedback, jgReportIcon, jgSmall } from './Jg82HistoryArt';
import './jg82-puzzle.css';
import './jg82-missing-report.css';
import { ensureJg82Session, clearJg82Session, jg82BankEnabled, jg82BankRequest } from './jg82BankSession';
import Jg82BankEntry from './Jg82BankEntry';
import Jg82HeaderLinks, { PuzzleMark } from './Jg82HeaderLinks';
import { requestJg82Correction } from './jg82CorrectionClient';
import { requestJg82FirestoreCorrection } from './jg82FirestoreCorrection';
import { 
  connectAuthEmulator, getAuth, signInAnonymously, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from 'firebase/auth';
import { 
  connectFirestoreEmulator, initializeFirestore, collection, onSnapshot, doc, setDoc, updateDoc, FieldPath, deleteDoc, query, Timestamp, getDocs, writeBatch, serverTimestamp, where, deleteField, getDoc, orderBy, limit, runTransaction
} from 'firebase/firestore';
import { useDrag, useDrop, DndProvider } from 'react-dnd'; 
import { HTML5Backend } from 'react-dnd-html5-backend';
import { 
  BookOpen, Download, Upload, X, Check, RefreshCw, WifiOff, LogOut, FileText, AlertCircle, Eye, Shield, User, Key, Edit, Pencil, Star, Coins, Eraser, Moon, PlusCircle, TrendingUp, Activity, BarChart2, Megaphone, Lock, Unlock, RotateCw, Printer, BellRing, Type, Minus, Plus 
, Ship, DownloadCloud, ChevronLeft, FilePlus, SquareCheck, SquareX } from 'lucide-react';
import { 
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LabelList, ReferenceLine 
} from 'recharts';

// --- 版本資訊 (V24 - 卡片分層) ---
const VERSION = isJg83 ? 'v24 - 卡片分層' : 'v26.2 - 聲音測試';
const appId = 'class-5a-app'; 

const originalFirebaseConfig = {
 apiKey: "AIzaSyArwz6gPeW9lNq_8LOfnKYwZmkRN-Wgtb8",
 authDomain: "class-5a-app.firebaseapp.com",
 projectId: "class-5a-app",
 storageBucket: "class-5a-app.firebasestorage.app",
 messagingSenderId: "828328241350",
 appId: "1:828328241350:web:5d39d529209f87a2540fc7",
 measurementId: "G-8VGE0WKD01"
};

const firebaseConfig = isJg83 ? jg83FirebaseConfig : (jg82PreviewFirebaseConfig || originalFirebaseConfig);

const ASSETS = {
  BRONZE_SOUND: 'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3', 
  GOLD_SOUND: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3', 
  CONFETTI_BG: 'https://i.gifer.com/origin/e2/e29a997a3a304523b087050074697df0_w200.gif'
};

const CoinIcon = ({ type, size = "w-8 h-8", textSize = "text-sm", innerSize = "w-3/5 h-3/5" }) => {
   const baseClasses = `rounded-full border-[4px] flex items-center justify-center shadow-lg ${size} bg-white`;
   if (type === 'GOLD') return (<div className={`${baseClasses} border-yellow-400 text-yellow-500 bg-yellow-50`} title="金幣"><Moon className={`${innerSize} fill-current`} /></div>);
   if (type === 'SILVER') return (<div className={`${baseClasses} border-gray-400 text-gray-500 bg-gray-50`} title="銀幣"><Star className={`${innerSize} fill-current`} /></div>);
   return (<div className={`${baseClasses} border-orange-700 text-orange-800 bg-orange-50`} title="銅幣"><span className={`font-bold ${textSize}`}>$</span></div>);
};

const DEFAULT_STUDENTS = isJg83 ? [] : jg82DefaultStudents;

const INITIAL_CATEGORIES = [{ name: '數課', order: 0 }, { name: '數習', order: 1 }, { name: '數八', order: 2 }, { name: '成語()+P.', order: 3 }, { name: '聯P.', order: 4 }, { name: '國', order: 5 }];
const ItemTypes = { ASSIGNMENT: 'assignment' };

const getAssignmentCollectionPath = () => `/artifacts/${appId}/public/data/assignments`;
const getAssignmentDatesPath = () => isJg83
  ? `/artifacts/${appId}/public/data/assignment_dates`
  : `/artifacts/${appId}/public/data/settings/jg82-calendar/dates`;
const getCategoryCollectionPath = () => `/artifacts/${appId}/public/data/categories`;
const getBankCollectionPath = () => `/artifacts/${appId}/public/data/student_bank`;
const getDailySettlementPath = () => `/artifacts/${appId}/public/data/daily_settlements`;

const safeNumber = (val) => { if (typeof val !== 'number') return 0; if (isNaN(val)) return 0; if (!isFinite(val)) return 0; return val; };

const SimpleStackedBarChart = ({ data, height = 300, puzzleView }) => {
    if (!data || !Array.isArray(data) || data.length === 0) { return <div className="h-full flex items-center justify-center text-gray-400 text-2xl font-bold">尚無統計數據</div>; }
    const cleanData = data.map(item => ({ ...item, value: safeNumber(item.value), details: { onTime: safeNumber(item.details?.onTime), late: safeNumber(item.details?.late), missing: safeNumber(item.details?.missing) } }));
    return (
        <ResponsiveContainer width="100%" height={height}>
            <BarChart data={cleanData} margin={{ top: 80, right: 60, left: 20, bottom: 10 }}>
                {puzzleView && <defs>
                    <linearGradient id="jg-mint" x2="0" y2="1"><stop stopColor="#a5e7c5" /><stop offset="1" stopColor="#72ccaa" /></linearGradient>
                    <linearGradient id="jg-honey" x2="0" y2="1"><stop stopColor="#ffe894" /><stop offset="1" stopColor="#ecb952" /></linearGradient>
                    <linearGradient id="jg-coral" x2="0" y2="1"><stop stopColor="#ffb3bd" /><stop offset="1" stopColor="#e97787" /></linearGradient>
                </defs>}
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="label" tick={{ fontSize: 24, fill: '#6B7280', fontWeight: 'bold' }} axisLine={{ stroke: '#9CA3AF' }} tickLine={false} height={60} />
                <YAxis hide />
                <Tooltip cursor={{ fill: '#F3F4F6' }} contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)', padding: '16px' }} itemStyle={{ fontSize: '24px', padding: '4px 0' }} labelStyle={{ fontSize: '24px', fontWeight: 'bold', color: '#374151', marginBottom: '8px' }} />
                <Legend wrapperStyle={{ paddingTop: '20px', fontSize: '24px' }} iconSize={24} />
                <Bar dataKey="details.onTime" name="準時" stackId="a" fill="#4ADE80" radius={[0, 0, 4, 4]}> <LabelList dataKey="details.onTime" position="center" style={{ fontSize: '28px', fontWeight: '900', fill: '#14532d', opacity: 0.9 }} formatter={(val) => val > 0 ? val : ''} /> </Bar>
                <Bar dataKey="details.late" name="補交" stackId="a" fill="#FACC15"> <LabelList dataKey="details.late" position="center" style={{ fontSize: '28px', fontWeight: '900', fill: '#713f12', opacity: 0.9 }} formatter={(val) => val > 0 ? val : ''} /> </Bar>
                <Bar dataKey="details.missing" name="缺交" stackId="a" fill="#F87171" radius={[4, 4, 0, 0]}> <LabelList dataKey="details.missing" position="center" style={{ fontSize: '28px', fontWeight: '900', fill: '#ffffff' }} formatter={(val) => val > 0 ? val : ''} /> <LabelList dataKey="value" position="top" offset={15} style={{ fontSize: '36px', fontWeight: '900', fill: '#1f2937' }} formatter={(val) => val.toFixed(1)} /> </Bar>
            </BarChart>
        </ResponsiveContainer>
    );
};

const CustomizedDot = (props) => { const { cx, cy, value } = props; if (!cx || !cy) return null; let fill = "#ef4444"; let stroke = "#fee2e2"; if (value >= 80) { fill = "#22c55e"; stroke = "#dcfce7"; } else if (value >= 60) { fill = "#eab308"; stroke = "#fef9c3"; } return ( <svg x={cx - 10} y={cy - 10} width={20} height={20}> <circle cx="10" cy="10" r="8" fill={fill} stroke="white" strokeWidth="3" /> <circle cx="10" cy="10" r="10" fill="none" stroke={stroke} strokeWidth="1" /> </svg> ); };
const CustomTooltip = ({ active, payload, label }) => { if (active && payload && payload.length && payload[0].payload) { const data = payload[0].payload; const details = data.details || { onTime: 0, late: 0, missing: 0 }; const safeValue = safeNumber(data.value); return ( <div className="bg-white p-4 rounded-2xl shadow-xl border border-gray-100 min-w-[180px]"> <p className="text-2xl font-bold text-gray-700 mb-2 border-b pb-2 border-gray-200">{label} <span className="text-blue-600 ml-2">({safeValue.toFixed(1)}分)</span></p> <div className="flex flex-col gap-1 text-xl"> <p className="text-green-700 font-bold">🟢 準時：{safeNumber(details.onTime)}</p> <p className="text-yellow-700 font-bold">🟡 補交：{safeNumber(details.late)}</p> <p className="text-red-600 font-bold">🔴 缺交：{safeNumber(details.missing)}</p> </div> </div> ); } return null; };
const SimpleLineChart = ({ data, height = 300 }) => { if (!data || !Array.isArray(data) || data.length === 0) { return <div className="h-full flex items-center justify-center text-gray-400 text-2xl font-bold">尚無統計數據</div>; } const cleanData = data.map(item => ({ ...item, value: safeNumber(item.value) })); return ( <ResponsiveContainer width="100%" height={height}> <LineChart data={cleanData} margin={{ top: 80, right: 60, left: 20, bottom: 10 }}> <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" /> <XAxis dataKey="label" tick={{ fontSize: 24, fill: '#6B7280', fontWeight: 'bold' }} axisLine={{ stroke: '#9CA3AF' }} tickLine={false} height={60} /> <YAxis domain={[0, 100]} tick={{ fontSize: 20, fill: '#9CA3AF' }} axisLine={false} tickLine={false} width={60} /> <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#9CA3AF', strokeWidth: 2, strokeDasharray: '5 5' }} /> <ReferenceLine y={100} stroke="#E5E7EB" strokeDasharray="3 3" label={{ position: 'top', value: '100', fill: '#D1D5DB', fontSize: 20 }} /> <ReferenceLine y={80} stroke="#4ADE80" strokeDasharray="5 5" label={{ position: 'insideTopRight', value: '80 (佳)', fill: '#4ADE80', fontSize: 20, fontWeight: 'bold' }} /> <ReferenceLine y={60} stroke="#F87171" strokeDasharray="5 5" label={{ position: 'insideTopRight', value: '60 (及格)', fill: '#F87171', fontSize: 20, fontWeight: 'bold' }} /> <Line type="linear" dataKey="value" stroke="#3B82F6" strokeWidth={6} dot={<CustomizedDot />} activeDot={{ r: 12, strokeWidth: 0 }} animationDuration={1500}> <LabelList dataKey="value" position="top" offset={20} style={{ fontSize: '28px', fontWeight: '900' }} formatter={(val) => safeNumber(val).toFixed(1)} fill="#3B82F6" /> </Line> </LineChart> </ResponsiveContainer> ); };

const getStatusFeedback = (score, emergency) => {
    if (emergency.isEmergency) return { text: "❌ 紅燈警報！缺交太多了，請檢查聯絡簿。", color: "text-red-600", bg: "bg-red-50", border: "border-red-500", isAlert: true };
    const s = parseFloat(score);
    if (isNaN(s)) return { text: "⚪ 資料不足", color: "text-gray-400", bg: "bg-white", border: "border-gray-300" };
    if (s >= 100) return { text: "🏆 完美無瑕！作業全勤且準時！", color: "text-blue-600", bg: "bg-white", border: "border-blue-600" };
    if (s >= 95) return { text: "✨ 超級優秀！你的自律讓人佩服。", color: "text-blue-500", bg: "bg-white", border: "border-blue-500" };
    if (s >= 90) return { text: "🌟 表現極佳！絕大多數都準時完成。", color: "text-green-600", bg: "bg-white", border: "border-green-600" };
    if (s >= 85) return { text: "👍 很不錯喔！作業狀況相當穩定。", color: "text-green-500", bg: "bg-white", border: "border-green-500" };
    if (s >= 80) return { text: "👌 保持水準！要減少遲交的情況。", color: "text-lime-600", bg: "bg-white", border: "border-lime-600" };
    if (s >= 70) return { text: "💪 再加油點！遲交缺交頻率變高了。", color: "text-yellow-600", bg: "bg-white", border: "border-yellow-600" };
    return { text: "⚠️ 勉強及格！作業狀況令人擔心。", color: "text-orange-500", bg: "bg-white", border: "border-orange-500" };
};

const getTrendFeedback = (score) => {
    const s = parseFloat(score);
    if (isNaN(s)) return { text: "資料不足", color: "text-gray-400", bg: "bg-gray-100", border: "border-gray-300" };
    if (s === 100) return { text: "👑 傳奇等級！完美的 100 分！", color: "text-purple-600", bg: "bg-purple-50", border: "border-purple-500" };
    if (s >= 98) return { text: "🎖️ 頂尖卓越！幾乎完美的表現！", color: "text-indigo-600", bg: "bg-indigo-50", border: "border-indigo-500" };
    if (s >= 96) return { text: "🌟 出類拔萃！令人驚嘆的自律！", color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-500" };
    if (s >= 94) return { text: "✨ 極度優秀！保持得非常好！", color: "text-cyan-600", bg: "bg-cyan-50", border: "border-cyan-500" };
    if (s >= 90) return { text: "👍 非常棒！是大家學習的榜樣。", color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-500" };
    if (s >= 85) return { text: "🌿 表現優異，維持在高水準。", color: "text-green-600", bg: "bg-green-50", border: "border-green-500" };
    if (s >= 81) return { text: "😊 相當不錯，繼續保持節奏。", color: "text-lime-600", bg: "bg-lime-50", border: "border-lime-500" };
    if (s >= 75) return { text: "🆗 表現尚可，還有進步空間。", color: "text-yellow-600", bg: "bg-yellow-50", border: "border-yellow-500" };
    if (s >= 70) return { text: "😐 普普通通，遲交稍微多了點。", color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-500" };
    if (s >= 65) return { text: "😟 需要注意，分數開始下滑囉。", color: "text-orange-500", bg: "bg-orange-50", border: "border-orange-500" };
    if (s >= 60) return { text: "⚠️ 低空飛過，請再多用點心。", color: "text-orange-600", bg: "bg-orange-100", border: "border-orange-600" };
    if (s >= 50) return { text: "🛑 不及格邊緣！必須修正態度！", color: "text-red-500", bg: "bg-red-50", border: "border-red-400" };
    if (s >= 40) return { text: "🌧️ 狀況不佳，缺交遲交太頻繁。", color: "text-red-600", bg: "bg-red-50", border: "border-red-500" };
    if (s >= 30) return { text: "⛈️ 雷雨警報，信用分數嚴重透支。", color: "text-red-700", bg: "bg-red-100", border: "border-red-600" };
    if (s >= 20) return { text: "💔 令人擔憂，作業幾乎都沒完成。", color: "text-red-800", bg: "bg-red-100", border: "border-red-700" };
    if (s >= 10) return { text: "🆘 緊急狀態，幾乎一片空白。", color: "text-red-900", bg: "bg-red-200", border: "border-red-800" };
    if (s >= 5) return { text: "🌫️ 幾近空白，請不要放棄學習！", color: "text-gray-600", bg: "bg-gray-200", border: "border-gray-500" };
    return { text: "🌑 完全空白，請重新開始努力！", color: "text-gray-800", bg: "bg-gray-300", border: "border-gray-700" };
};

const getOverallBadge = (score) => {
    const s = parseFloat(score);
    if (isNaN(s)) return { animal: "🥚 蛋", comment: "尚未孵化" };
    if (s >= 100) return { animal: "🐲 神龍", comment: "作業全勤無缺，品質完美無瑕。" };
    if (s >= 97) return { animal: "🦁 獅王", comment: "態度極度自律，對自我要求高。" };
    if (s >= 94) return { animal: "🦅 雄鷹", comment: "繳交迅速確實，準確率非常高。" };
    if (s >= 91) return { animal: "🐆 獵豹", comment: "訂正效率驚人，很少拖泥帶水。" };
    if (s >= 88) return { animal: "🐴 駿馬", comment: "保持穩定節奏，作業習慣良好。" };
    if (s >= 85) return { animal: "🐺 戰狼", comment: "能夠自我鞭策，按時完成任務。" };
    if (s >= 82) return { animal: "🦊 靈狐", comment: "繳交穩定，若能多點細心會更棒。" };
    if (s >= 77) return { animal: "🦉 貓頭鷹", comment: "逐漸掌握要領，學習狀況回穩。" };
    if (s >= 72) return { animal: "🐻 大熊", comment: "累積實力中，細心度略顯不足。" };
    if (s >= 67) return { animal: "🐘 大象", comment: "腳踏實地，速度慢但願意補救。" };
    if (s >= 60) return { animal: "🦈 鯊魚", comment: "努力跟上進度，正視缺交問題。" };
    if (s >= 50) return { animal: "🦘 袋鼠", comment: "再跳一步就及格，請補齊缺交。" };
    if (s >= 40) return { animal: "🐿️ 松鼠", comment: "積少成多，請勿隨意放棄作業。" };
    if (s >= 30) return { animal: "🐇 白兔", comment: "別在中途停下休息，趕快追上進度！" };
    if (s >= 20) return { animal: "🦔 刺蝟", comment: "面對作業不逃避，勇敢承擔責任。" };
    if (s >= 10) return { animal: "🐢 烏龜", comment: "只要肯開始，總會完成，慢也沒關係。" };
    return { animal: "🌱 種子", comment: "埋入土裡太久了，請讓學習發芽。" };
};

const SyncTasksModal = ({ candidates, sourceDate, onConfirm, onClose }) => {
  const [items, setItems] = useState(candidates.map(c => ({ name: c, selected: true })));

  const toggleItem = (idx) => {
    const newItems = [...items];
    newItems[idx].selected = !newItems[idx].selected;
    setItems(newItems);
  };

  const handleNameChange = (idx, newName) => {
    const newItems = [...items];
    newItems[idx].name = newName;
    setItems(newItems);
  };

  const moveUp = (idx) => {
    if (idx === 0) return;
    const newItems = [...items];
    [newItems[idx - 1], newItems[idx]] = [newItems[idx], newItems[idx - 1]];
    setItems(newItems);
  };

  const moveDown = (idx) => {
    if (idx === items.length - 1) return;
    const newItems = [...items];
    [newItems[idx + 1], newItems[idx]] = [newItems[idx], newItems[idx + 1]];
    setItems(newItems);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[110000] p-4 backdrop-blur-sm">
      <div className="bg-white rounded-[2.5rem] shadow-2xl p-8 w-full max-w-2xl border-8 border-amber-400 animate-in zoom-in duration-300">
        <h3 className="text-4xl font-black text-gray-800 mb-6 flex items-center gap-3">
          <Ship className="w-10 h-10 text-blue-600" /> 同步任務清單
        </h3>
        <p className="text-xl text-blue-600 mb-4 font-bold bg-blue-50 p-3 rounded-xl border border-blue-200">
          偵測到前一上課日 ({sourceDate}) 的任務紀錄。
        </p>
        
        <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-2 custom-scrollbar mb-8">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-3 p-4 bg-gray-50 rounded-2xl border-2 border-gray-100 hover:border-blue-200 transition-all group">
              <input type="checkbox" checked={item.selected} onChange={() => toggleItem(idx)} className="w-10 h-10 accent-blue-600 cursor-pointer shrink-0" />
              
              <input 
                type="text" 
                value={item.name} 
                onChange={(e) => handleNameChange(idx, e.target.value)} 
                className={`flex-1 text-2xl font-bold bg-transparent outline-none border-b-2 ${item.selected ? 'border-blue-300 text-gray-800' : 'border-transparent text-gray-400'}`} 
                disabled={!item.selected} 
              />

              <div className="flex flex-col gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                <button onClick={() => moveUp(idx)} className="p-1 hover:bg-blue-100 rounded text-blue-600" title="上移"><ChevronLeft className="w-6 h-6 rotate-90" /></button>
                <button onClick={() => moveDown(idx)} className="p-1 hover:bg-blue-100 rounded text-blue-600" title="下移"><ChevronLeft className="w-6 h-6 -rotate-90" /></button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-4">
          <button onClick={onClose} className="flex-1 py-4 bg-gray-200 text-gray-600 rounded-2xl text-2xl font-black hover:bg-gray-300 transition-all">取消並手動</button>
          <button onClick={() => onConfirm(items.filter(i => i.selected && i.name.trim()))} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl text-2xl font-black shadow-lg hover:bg-blue-700 active:scale-95 transition-all"> 確認匯入 ({items.filter(i => i.selected).length} 項) </button>
        </div>
      </div>
    </div>
  );
};

const StudentHistoryModal = ({ student, allAssignmentsByDate, onClose, bankBalance, semesterId, puzzleView }) => {
    const [viewMode, setViewMode] = useState('STATUS'); 
    if (!student) return null;
    const maskedName = student.name[0] + 'O' + student.name.slice(2);
    
    const getDaysDiff = (dateString, completedAt) => { try { const targetDate = new Date(dateString); if (isNaN(targetDate.getTime())) return 0; targetDate.setHours(0,0,0,0); let completedDate = new Date(); if (completedAt) { if (typeof completedAt.toDate === 'function') completedDate = completedAt.toDate(); else if (completedAt.seconds) completedDate = new Date(completedAt.seconds * 1000); else completedDate = new Date(completedAt); } if (isNaN(completedDate.getTime())) return 0; completedDate.setHours(0,0,0,0); return Math.max(0, Math.floor((completedDate - targetDate) / (1000 * 60 * 60 * 24))); } catch (e) { return 0; } };
    const getDelayFromToday = (dateString) => { try { const today = new Date(); today.setHours(0, 0, 0, 0); const target = new Date(dateString); if (isNaN(target.getTime())) return 0; target.setHours(0, 0, 0, 0); return Math.floor((today - target) / (1000 * 60 * 60 * 24)); } catch(e) { return 0; } };
    
    const { healthData, trendData, summaryStats, trendStats, emergencyData, overallData } = useMemo(() => {
        const healthByMonth = {}; const trendByMonth = {};
        let totalItems = 0; let totalDays = 0; let totalHealthPoints = 0; let totalTrendPoints = 0;
        let itemsCompleted = 0; let itemsLate = 0; let itemsMissing = 0; let daysCompleted = 0; let daysLate = 0; let daysMissing = 0;
        let currentMissingCount = 0; let maxDelayDays = 0;
        
        const assignmentsData = allAssignmentsByDate || {};
        const sortedDates = Object.keys(assignmentsData).sort();
        
        sortedDates.forEach(date => {
            const dateObj = new Date(date); 
            if (isNaN(dateObj.getTime())) return;
            const monthKey = `${dateObj.getMonth() + 1}月`;
            
            if (!healthByMonth[monthKey]) healthByMonth[monthKey] = { totalPoints: 0, count: 0, onTime: 0, late: 0, missing: 0 };
            if (!trendByMonth[monthKey]) trendByMonth[monthKey] = { totalPoints: 0, count: 0, onTime: 0, late: 0, missing: 0 };
            
            const assignments = assignmentsData[date] || []; 
            if (assignments.length === 0) return;
            
            totalDays++; let dayHasMissing = false; let dayHasLate = false;
            
            assignments.forEach(assign => {
                const status = assign.submissionStatus?.[student.id]; 
                const completedAt = assign.completedAt?.[student.id];
                let tScore = 0;
                
                if (status === false) { 
                    itemsMissing++; trendByMonth[monthKey].missing++; currentMissingCount++; dayHasMissing = true; 
                    const delay = getDelayFromToday(date); if (delay > maxDelayDays) maxDelayDays = delay; 
                    tScore = 0; 
                } else if (status === 'late') { 
                    itemsLate++; trendByMonth[monthKey].late++; dayHasLate = true; 
                    if (completedAt) { const daysLate = getDaysDiff(date, completedAt); tScore = Math.max(0, 100 - (daysLate * 5)); } 
                    else { tScore = 60; } 
                } else { 
                    itemsCompleted++; trendByMonth[monthKey].onTime++; tScore = 100; 
                }
                trendByMonth[monthKey].totalPoints += tScore; trendByMonth[monthKey].count++; totalTrendPoints += tScore; totalItems++;
            });
            
            let dayScore = 0; 
            if (dayHasMissing) { dayScore = 0; healthByMonth[monthKey].missing++; daysMissing++; } 
            else if (dayHasLate) { dayScore = 60; healthByMonth[monthKey].late++; daysLate++; } 
            else { dayScore = 100; healthByMonth[monthKey].onTime++; daysCompleted++; }
            
            healthByMonth[monthKey].totalPoints += dayScore; healthByMonth[monthKey].count++; totalHealthPoints += dayScore;
        });

        const safeDiv = (a, b) => (b === 0 ? 0 : a / b);
        const healthChart = Object.keys(healthByMonth).map(key => ({ label: key, value: safeDiv(healthByMonth[key].totalPoints, healthByMonth[key].count), details: healthByMonth[key] }));
        const trendChart = Object.keys(trendByMonth).map(key => ({ label: key, value: safeDiv(trendByMonth[key].totalPoints, trendByMonth[key].count), details: trendByMonth[key] }));
        
        const avgHealthScore = safeNumber(safeDiv(totalHealthPoints, totalDays)); 
        const avgTrendScore = safeNumber(safeDiv(totalTrendPoints, totalItems));
        const overallScore = safeNumber((avgHealthScore + avgTrendScore) / 2).toFixed(1);
        
        const isEmergency = currentMissingCount >= 3;
        return { 
            healthData: healthChart, 
            trendData: trendChart, 
            summaryStats: { days: { total: totalDays, completed: daysCompleted, late: daysLate, missing: daysMissing }, items: { total: totalItems, completed: itemsCompleted, late: itemsLate, missing: itemsMissing }, avgScore: avgHealthScore.toFixed(1) }, 
            trendStats: { avgScore: avgTrendScore.toFixed(1) }, 
            emergencyData: { isEmergency, maxDelayDays, currentMissingCount }, 
            overallData: { score: overallScore } 
        };
    }, [allAssignmentsByDate, student.id]);

    const currentFeedback = viewMode === 'STATUS' ? getStatusFeedback(summaryStats.avgScore, emergencyData) : getTrendFeedback(trendStats.avgScore);
    const overallBadge = getOverallBadge(overallData.score);
    const currentStats = viewMode === 'STATUS' ? summaryStats.days : summaryStats.items;
    const statsUnit = viewMode === 'STATUS' ? '天' : '項';
    const safeChartData = (viewMode === 'STATUS' ? healthData : trendData) || [];

    return (
        <div className={`fixed inset-0 bg-gray-900 bg-opacity-80 flex items-center justify-center z-[99999] p-4 backdrop-blur-sm animate-fade-in ${puzzleView ? 'v16-original-history' : ''}`}
             data-page={puzzleView ? viewMode : undefined} data-alert={puzzleView ? currentFeedback.isAlert : undefined}
             role={puzzleView ? 'dialog' : undefined} aria-label={puzzleView ? maskedName + ' 的學習歷程' : undefined}>
            <div className={`bg-white rounded-3xl shadow-2xl w-full max-w-[98vw] h-[98vh] flex flex-col overflow-hidden border-[8px] ${currentFeedback.isAlert ? 'border-red-500' : 'border-white'}`}>
                <div className={`jh-head px-4 py-3 flex justify-between items-center text-white shrink-0 transition-colors duration-500 ${currentFeedback.isAlert ? 'bg-red-600' : (viewMode === 'TREND' ? 'bg-gradient-to-r from-blue-600 to-cyan-500' : 'bg-gradient-to-r from-indigo-600 to-purple-500')}`}>
                    <div className="flex items-center gap-4 w-full">
                        <div className="flex items-center gap-4 shrink-0">
                            <div className={`w-20 h-20 bg-white rounded-full flex items-center justify-center text-4xl font-bold shadow-lg border-4 ${currentFeedback.isAlert ? 'text-red-600 border-red-200' : (viewMode === 'TREND' ? 'text-blue-600 border-blue-200' : 'text-indigo-600 border-indigo-200')}`}>{student.id}</div>
                            <div className="flex flex-col justify-center">
                                <h2 className="text-5xl font-black tracking-wide leading-none mb-1">{maskedName} 的學習歷程</h2>
                                <p className="text-white/90 text-2xl font-medium flex items-center gap-2"><Activity className="w-5 h-5" /> {semesterId === 'S1' ? '上學期' : '下學期'}綜合分析報表</p>
                            </div>
                        </div>
                        <div className="h-12 w-[2px] bg-white/30 mx-2"></div>
                        <div className="flex flex-1 items-center bg-white/10 rounded-xl px-4 py-2 backdrop-blur-sm border border-white/20 h-full">
                            <div className="flex flex-col shrink-0 mr-4">
                                <div className="text-xl font-bold text-white/80 mb-0">{puzzleView ? jgSmall('cup') : '🏆'} 綜合總分</div>
                                <span className="text-6xl font-black text-yellow-300 drop-shadow-md leading-none">{overallData.score}</span>
                            </div>
                            <div className="h-10 w-[2px] bg-white/30 mr-4"></div>
                            <div className="flex items-center flex-1">
                                <span className="text-5xl font-bold text-white mr-3 shrink-0">{puzzleView ? jgReportIcon(overallBadge.animal) : overallBadge.animal}</span>
                                <div className="text-4xl font-medium text-white/95 leading-tight overflow-hidden text-ellipsis whitespace-nowrap bg-white/20 px-3 py-1 rounded-lg backdrop-blur-md border border-white/30">{overallBadge.comment}</div>
                            </div>
                        </div>
                    </div>
                    <button onClick={onClose} aria-label="關閉學習歷程" className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition backdrop-blur-md ml-3 shrink-0"><X className="w-6 h-6" /></button>
                </div>
                <div className="jh-tabs bg-gray-100 p-3 flex justify-between items-center shadow-inner shrink-0">
                    <div className="flex gap-3">
                        <button onClick={() => setViewMode('STATUS')} className={`px-6 py-3 rounded-xl text-3xl font-bold transition-all duration-300 flex items-center gap-2 ${viewMode === 'STATUS' ? 'bg-white text-indigo-600 shadow-md ring-2 ring-indigo-200' : 'text-gray-500 hover:bg-gray-200'}`}><BarChart2 className="w-8 h-8"/> 狀況統計</button>
                        <button onClick={() => setViewMode('TREND')} className={`px-6 py-3 rounded-xl text-3xl font-bold transition-all duration-300 flex items-center gap-2 ${viewMode === 'TREND' ? 'bg-white text-blue-600 shadow-md ring-2 ring-blue-200' : 'text-gray-500 hover:bg-gray-200'}`}><TrendingUp className="w-8 h-8"/> 績效分數</button>
                    </div>
                    <div className="bg-white px-6 py-2 rounded-xl shadow-sm border border-gray-200 flex items-center gap-4">
                        <span className="text-gray-500 text-2xl font-bold flex items-center gap-2"><Coins className="w-8 h-8 text-yellow-500"/> 目前資產:</span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-5xl font-black text-gray-800">{bankBalance?.gold || 0}</span><span className="text-2xl text-yellow-500 font-bold">金</span>
                            <span className="text-4xl text-gray-300 font-light">/</span>
                            <span className="text-5xl font-black text-gray-800">{bankBalance?.silver || 0}</span><span className="text-2xl text-gray-400 font-bold">銀</span>
                        </div>
                    </div>
                </div>
                <div className={`jh-body flex-1 overflow-auto p-4 ${currentFeedback.bg} flex flex-col gap-4`}>
                    <div className="flex gap-4 mb-2 shrink-0">
                        <div className="bg-white p-4 rounded-[2rem] shadow-sm border border-gray-100 flex flex-col justify-center items-center relative overflow-hidden shrink">
                            <div className="absolute top-0 left-0 w-full h-3 bg-gradient-to-r from-blue-400 to-indigo-500"></div>
                            <p className="text-gray-500 text-3xl font-bold mb-3">本學期{viewMode === 'STATUS' ? '統計天數' : '作業總數'}</p>
                            <div className="flex items-end gap-3 justify-center">
                                <div className="flex items-baseline leading-none">
                                    <span className={`text-7xl font-black ${viewMode === 'STATUS' ? 'text-indigo-600' : 'text-blue-600'}`}>{currentStats.total}</span>
                                    <span className="text-4xl text-gray-400 font-bold ml-1">{statsUnit}</span>
                                </div>
                                <div className="flex gap-2">
                                    <div className="flex flex-col items-center bg-green-50 px-3 py-1 rounded-lg border border-green-100">
                                        <span className="text-3xl font-bold text-green-600 leading-none">{currentStats.completed}</span>
                                        <span className="text-base text-green-800 font-bold">準時</span>
                                    </div>
                                    <div className="flex flex-col items-center jh-late-count bg-yellow-50 px-3 py-1 rounded-lg border border-yellow-100">
                                        <span className="text-3xl font-bold text-yellow-600 leading-none">{currentStats.late}</span>
                                        <span className="text-base text-yellow-800 font-bold">遲交</span>
                                    </div>
                                    <div className="flex flex-col items-center bg-red-50 px-3 py-1 rounded-lg border border-red-100">
                                        <span className="text-3xl font-bold text-red-600 leading-none">{currentStats.missing}</span>
                                        <span className="text-base text-red-800 font-bold">缺交</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className={`jh-feedback p-4 rounded-[2rem] shadow-sm border-l-[10px] flex items-center justify-between grow ${currentFeedback.border} ${currentFeedback.bg}`}>
                            <div className="flex flex-col items-center gap-0 pl-4 shrink-0">
                                <span className="text-2xl font-bold text-gray-400 mb-0">健康指數</span>
                                <div className="flex items-baseline">
                                    <span className={`text-7xl font-black leading-none ${currentFeedback.color}`}>{viewMode === 'STATUS' ? summaryStats.avgScore : trendStats.avgScore}</span>
                                    <span className="text-3xl text-gray-400 font-bold ml-2">分</span>
                                </div>
                            </div>
                            <div className="flex-1 pl-6 border-l-2 border-gray-200/50 ml-6">
                                <p className={`${currentFeedback.color} font-bold text-4xl leading-tight text-left`}>{puzzleView ? jgFeedback(viewMode, currentFeedback.text) : currentFeedback.text}</p>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-col gap-4">
                        <div className="bg-white p-4 rounded-[2rem] shadow-sm border border-gray-200 h-[550px] shrink-0">
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-4xl font-bold text-gray-700 flex items-center">{viewMode === 'TREND' ? (<><TrendingUp className="w-10 h-10 mr-3 text-blue-500" /> 作業績效趨勢圖</>) : (<><BarChart2 className="w-10 h-10 mr-3 text-indigo-500" /> 每月作業狀況分佈</>)}</h3>
                            </div>
                            <div className="w-full h-[450px]">{viewMode === 'TREND' ? ( <SimpleLineChart data={safeChartData} height={450} /> ) : ( <SimpleStackedBarChart data={safeChartData} height={450} puzzleView={puzzleView} /> )}</div>
                        </div>
                        <div className="bg-white rounded-[2rem] shadow-sm border border-gray-200 overflow-hidden">
                            <div className="p-5 bg-gray-50 border-b border-gray-200 flex items-center gap-3">
                                <FileText className="w-10 h-10 text-gray-700" />
                                <span className="text-4xl font-extrabold text-gray-700">詳細數據列表</span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-gray-200">
                                    <thead className="bg-white"><tr><th className="px-6 py-4 text-left text-3xl font-bold text-gray-600">月份</th><th className="px-6 py-4 text-center text-3xl font-bold text-green-600">準時</th><th className="px-6 py-4 text-center text-3xl font-bold text-yellow-600">補交</th><th className="px-6 py-4 text-center text-3xl font-bold text-red-600">缺交</th><th className="px-6 py-4 text-center text-3xl font-bold text-blue-600">{viewMode === 'STATUS' ? '健康平均' : '績效平均'}</th></tr></thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {safeChartData.map((row, idx) => {
                                            const tVal = row.value || 0;
                                            return (
                                                <tr key={idx} className="hover:bg-gray-50"><td className="px-6 py-4 text-3xl font-bold text-gray-800">{row.label}</td><td className="px-6 py-4 text-center text-3xl font-medium text-gray-600">{row.details.onTime}</td><td className="px-6 py-4 text-center text-3xl font-medium text-gray-600">{row.details.late}</td><td className="px-6 py-4 text-center text-3xl font-medium text-gray-600">{row.details.missing}</td><td className="px-6 py-4 text-center"><span className={`inline-block px-4 py-2 rounded-full text-3xl font-bold ${tVal >= 90 ? 'bg-green-100 text-green-700' : (tVal >= 60 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700')}`}>{tVal.toFixed(1)}</span></td></tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const RewardOverlay = ({ type, onClose }) => {
    const soundUrl = type === 'GOLD_CLEAR' ? ASSETS.GOLD_SOUND : ASSETS.BRONZE_SOUND;
    const duration = type === 'GOLD_CLEAR' ? 6000 : 1000;

    useEffect(() => { const timer = setTimeout(() => { onClose(); }, duration); return () => clearTimeout(timer); }, [duration, onClose]);

    if (type === 'GOLD_CLEAR') {
        return (
            <div className="fixed inset-0 z-[10000] flex items-center justify-center pointer-events-none overflow-hidden">
                <audio autoPlay src={soundUrl} />
                <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in"></div>
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-50 animate-pulse"></div>
                <div className="absolute inset-0 bg-contain bg-center opacity-80" style={{ backgroundImage: `url(${ASSETS.CONFETTI_BG})` }}></div>

                <div className="relative flex flex-col items-center justify-center animate-bounce-in bg-white/10 p-12 rounded-[3rem] backdrop-blur-md border-4 border-yellow-300 shadow-[0_0_100px_rgba(255,215,0,0.6)]">
                    <div className="text-[12rem] filter drop-shadow-[0_0_50px_rgba(255,215,0,0.8)] animate-pulse">🎉</div>
                    <div className="text-8xl font-black text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 to-yellow-600 drop-shadow-2xl mt-4 border-text-white text-center leading-tight">
                        完成全部作業！<br/>你真棒 👍
                    </div>
                    <div className="flex items-center gap-6 mt-8 animate-bounce bg-white/20 px-8 py-4 rounded-2xl border border-white/40">
                       <span className="text-7xl">💰</span>
                       <div className="flex flex-col items-start">
                          <span className="text-5xl text-yellow-300 font-black">+3 金幣</span>
                          <span className="text-3xl text-orange-200 font-bold">+10 銅幣</span>
                       </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center pointer-events-none">
            <audio autoPlay src={soundUrl} />
            <div className="bg-white/90 backdrop-blur-md px-12 py-8 rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.3)] transform scale-150 animate-pop-in border-4 border-orange-400 flex items-center gap-6">
                <div className="text-8xl">🥉</div>
                <div className="flex flex-col">
                    <span className="text-5xl font-black text-orange-600">訂正完成！</span>
                    <span className="text-3xl text-gray-600 font-bold mt-2">+10 銅幣</span>
                </div>
            </div>
        </div>
    );
};

const useStudentBank = (db, isAuthReady, isOffline, students, selectedAcademicYear = '115') => {
  const [bankData, setBankData] = useState({});
  // Receipts are an internal fast-path hint, not exported wallet balances.
  // The transaction always rechecks the actual daily receipt.
  const gameReceipts = useRef({});
  const bankRosterDependency = isJg83 || isOffline ? students : null;

  useEffect(() => {
    if (isOffline) {
      const initialData = {};
      students.forEach(s => initialData[s.id] = { gold: 0, silver: 0, bronze: 0 });
      setBankData(initialData);
      return;
    }
    if (!isAuthReady || !db) return;

    const q = query(collection(db, getBankCollectionPath()));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = {};
      const receipts = {};
      snapshot.forEach(doc => {
        const raw = doc.data();
        if (!isJg83 && raw.gameRewards) receipts[doc.id] = raw.gameRewards;
        if (selectedAcademicYear === '114' && !raw.years) {
          data[doc.id] = {
            gold: raw.gold || 0,
            silver: raw.silver || 0,
            bronze: raw.bronze || 0
          };
        } else {
          const yearData = raw.years?.[selectedAcademicYear] || { gold: 0, silver: 0, bronze: 0 };
          data[doc.id] = yearData;
        }
      });
      if (!isJg83) gameReceipts.current = receipts;
      setBankData(data);
    });

    return () => { unsubscribe(); gameReceipts.current = {}; };
  }, [isAuthReady, db, isOffline, bankRosterDependency, selectedAcademicYear]);

  const updateBankBalance = useCallback(async (studentId, goldChange, silverChange, bronzeChange, markGoldClaimedSemester = null) => {
    if (isOffline) {
      setBankData(prev => {
        const current = prev[studentId] || { gold: 0, silver: 0, bronze: 0 };
        const claimedSemesters = { ...(current.claimedSemesters || {}) };
        if (markGoldClaimedSemester) {
          claimedSemesters[markGoldClaimedSemester] = true;
        }
        return {
          ...prev,
          [studentId]: {
            ...current,
            gold: Math.max(0, (current.gold || 0) + goldChange),
            silver: Math.max(0, (current.silver || 0) + silverChange),
            bronze: Math.max(0, (current.bronze || 0) + bronzeChange),
            claimedSemesters
          }
        };
      });
      return;
    }

    if (!db) return;
    const docRef = doc(db, getBankCollectionPath(), studentId);
    try {
      const docSnap = await getDoc(docRef);
      const raw = docSnap.exists() ? docSnap.data() : {};
      const current = raw.years?.[selectedAcademicYear] || (selectedAcademicYear === '114' ? raw : {}) || { gold: 0, silver: 0, bronze: 0 };
      const claimedSemesters = { ...(current.claimedSemesters || {}) };

      if (markGoldClaimedSemester) {
        claimedSemesters[markGoldClaimedSemester] = true;
      }

      const newYearData = {
        ...current,
        gold: Math.max(0, (current.gold || 0) + goldChange),
        silver: Math.max(0, (current.silver || 0) + silverChange),
        bronze: Math.max(0, (current.bronze || 0) + bronzeChange),
        claimedSemesters,
        updatedAt: serverTimestamp()
      };

      await setDoc(docRef, {
        years: {
          ...(raw.years || {}),
          [selectedAcademicYear]: newYearData
        }
      }, { merge: true });
    } catch (e) {
      console.error("Update bank balance failed:", e);
    }
  }, [db, isOffline, selectedAcademicYear]);

  const setBankBalancedDirectly = useCallback(async (studentId, type, value) => {
    if (isOffline) {
      setBankData(prev => ({
        ...prev,
        [studentId]: { ...prev[studentId], [type]: value }
      }));
      return;
    }

    if (!db) return;
    const docRef = doc(db, getBankCollectionPath(), studentId);
    const docSnap = await getDoc(docRef);
    const raw = docSnap.exists() ? docSnap.data() : {};
    const current = raw.years?.[selectedAcademicYear] || (selectedAcademicYear === '114' ? raw : {}) || { gold: 0, silver: 0, bronze: 0 };

    await setDoc(docRef, {
      years: {
        ...(raw.years || {}),
        [selectedAcademicYear]: {
          ...current,
          [type]: value
        }
      }
    }, { merge: true });
  }, [db, isOffline, selectedAcademicYear]);

  const toggleClaimedSemester = useCallback(async (studentId, semesterId) => {
    if (!studentId || !semesterId) return;
    const currentStudent = bankData[studentId] || {};
    const currentSemesters = currentStudent.claimedSemesters || {};
    const newStatus = !currentSemesters[semesterId];

    if (isOffline) {
      setBankData(prev => ({
        ...prev,
        [studentId]: {
          ...prev[studentId],
          claimedSemesters: {
            ...(prev[studentId]?.claimedSemesters || {}),
            [semesterId]: newStatus
          }
        }
      }));
      return;
    }

    if (!db) return;
    const docRef = doc(db, getBankCollectionPath(), studentId);
    const docSnap = await getDoc(docRef);
    const raw = docSnap.exists() ? docSnap.data() : {};
    const current = raw.years?.[selectedAcademicYear] || (selectedAcademicYear === '114' ? raw : {}) || {};

    const updatedClaimedSemesters = {
      ...(current.claimedSemesters || {}),
      [semesterId]: newStatus
    };

    setBankData(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        claimedSemesters: updatedClaimedSemesters
      }
    }));

    await setDoc(docRef, {
      years: {
        ...(raw.years || {}),
        [selectedAcademicYear]: {
          ...current,
          claimedSemesters: updatedClaimedSemesters
        }
      }
    }, { merge: true });
  }, [db, isOffline, selectedAcademicYear, bankData]);

  return { bankData, updateBankBalance, setBankBalancedDirectly, setBankData, toggleClaimedSemester, gameReceipts };
};

const StudentBankModal = ({ bankData, onClose, onUpdateBalance, setBankBalancedDirectly, authMode, students, selectedSemester, toggleClaimedSemester, puzzleView, auth, isOffline, selectedAcademicYear }) => {
  const useBankServer = !isJg83 && jg82BankEnabled && !isOffline;
  const exchanging = useRef(false);
  const teacherUser = () => authMode === 'ADMIN' ? auth?.currentUser : null;
  const bankEntry = !isJg83 && authMode === 'ADMIN' && <Jg82BankEntry />;
  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => { 
        const bankA = bankData[a.id] || { bronze: 0, silver: 0, gold: 0 }; 
        const bankB = bankData[b.id] || { bronze: 0, silver: 0, gold: 0 }; 
        if (bankA.gold !== bankB.gold) return bankB.gold - bankA.gold; 
        if (bankA.silver !== bankB.silver) return bankB.silver - bankA.silver; 
        if (bankA.bronze !== bankB.bronze) return bankB.bronze - bankA.bronze; 
        return parseInt(a.id) - parseInt(b.id); 
    });
  }, [bankData, students]); 

  const handleInputChange = (studentId, type, value) => {
    if (authMode !== 'ADMIN') return;
    const numVal = value === '' ? 0 : parseInt(value, 10);
    if (!Number.isSafeInteger(numVal) || numVal < 0) return;
    if (useBankServer) {
      jg82BankRequest('set-coin', {studentId,academicYear:selectedAcademicYear,coin:type,value:numVal},teacherUser())
        .catch(error=>alert(error.message));
      return;
    }
    setBankBalancedDirectly(studentId,type,numVal);
  };

  const handleResetAll = async (studentId) => {
      if (authMode !== 'ADMIN') return;
      if (!window.confirm(`確定要將學生 ${studentId} 的【所有資產】歸零嗎？`)) return;
      if (useBankServer) {
        await jg82BankRequest('reset-wallet',{studentId,academicYear:selectedAcademicYear},teacherUser())
          .catch(error=>alert(error.message));
        return;
      }
      setBankBalancedDirectly(studentId, 'gold', 0);
      setBankBalancedDirectly(studentId, 'silver', 0);
      setBankBalancedDirectly(studentId, 'bronze', 0);
  };

  const handleExchange = async (studentId, type) => {
      if (useBankServer) {
        if (exchanging.current) return;
        exchanging.current = true;
        try {
          if (authMode !== 'ADMIN' && !await ensureJg82Session(studentId)) return;
          await jg82BankRequest('convert',{studentId,academicYear:selectedAcademicYear,mode:type,requestKey:crypto.randomUUID()},teacherUser());
        } catch (error) {
          alert(error.message);
        } finally {
          exchanging.current = false;
        }
        return;
      }
      const bal = bankData[studentId] || { gold: 0, silver: 0, bronze: 0 };
      if (type === 'B2S') {
          if ((bal.bronze || 0) >= 100) { onUpdateBalance(studentId, 0, 1, -100); } 
          else { alert("銅幣不足 100，無法兌換！"); }
      } else if (type === 'S2G') {
          if ((bal.silver || 0) >= 10) { onUpdateBalance(studentId, 1, -10, 0); } 
          else { alert("銀幣不足 10，無法兌換！"); }
      }
  };

  const handleResetClass = async () => {
      if (authMode !== 'ADMIN') return;
      if(!window.confirm("⚠️ 危險操作：確定要將「全班所有人的錢」全部歸零嗎？\n此操作無法復原！")) return;
      if(!window.confirm("再次確認：您真的要歸零全班嗎？")) return;
      if (useBankServer) {
        const requests = students.map(({id})=>jg82BankRequest('reset-wallet',{
          studentId:id,academicYear:selectedAcademicYear,
        },teacherUser()));
        const failed = (await Promise.allSettled(requests)).filter(result=>result.status === 'rejected').length;
        if (failed) alert('有 '+failed+' 位學生未能歸零，請核對存簿。');
        return;
      }
      students.forEach(s => {
          setBankBalancedDirectly(s.id, 'gold', 0);
          setBankBalancedDirectly(s.id, 'silver', 0);
          setBankBalancedDirectly(s.id, 'bronze', 0);
      });
  };

  if (puzzleView) {
    return <Jg82Ledger sortedStudents={sortedStudents} bankData={bankData} selectedSemester={selectedSemester}
                       authMode={authMode} close={onClose} setBalance={handleInputChange}
                       exchange={handleExchange} reset={handleResetAll} resetClass={handleResetClass} extraActions={bankEntry} />;
  }

  return (
    <div className="fixed inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center z-[10000] p-4">
      <div className={`bg-white rounded-xl shadow-2xl w-full max-w-7xl h-[90vh] flex flex-col border-4 border-orange-400 transition-colors duration-300`}>
        <div className="jg82-bears-ledger-header bg-gray-100 p-4 border-b flex justify-between items-center shrink-0">
          <div className="text-3xl font-bold text-gray-700 flex items-center gap-2">
            <span className="text-4xl">💰</span> 訂正存簿 <span className="text-xl font-normal text-gray-400 ml-4">(修改期間順序固定，重新開啟後更新排名)</span>
          </div>
          {bankEntry}
          <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full transition"><X className="w-8 h-8" /></button>
        </div>

        <div className={`flex-1 overflow-auto p-4 bg-orange-50`}>
          <table className="w-full bg-white shadow-sm rounded-lg border border-gray-200 relative border-collapse">
            <thead className="bg-gray-100 sticky top-0 z-[150] shadow-md">
                <tr className="border-b-2 border-gray-300">
                  <th className="p-3 text-2xl w-20 text-center bg-gray-100 sticky left-0 z-[120]">排名</th>
                  <th className="p-3 text-2xl w-24 text-center bg-gray-100 sticky left-[80px] z-[120]">座號</th>
                  <th className="p-3 text-2xl text-left bg-gray-100 sticky left-[176px] z-[120] border-r-2 border-gray-300 shadow-[2px_0_5px_rgba(0,0,0,0.1)] w-40 whitespace-nowrap">姓名</th>                  
                  <th className="p-3 text-2xl w-32 bg-yellow-50 text-yellow-700 text-center">金幣</th>
                  <th className="p-3 text-2xl w-32 bg-gray-50 text-gray-700 text-center border-l border-gray-200">銀幣</th>
                  <th className="p-3 text-2xl w-32 bg-orange-50 text-orange-700 text-center border-l border-gray-200">銅幣</th>
                  <th className="p-3 text-2xl w-36 bg-amber-50/50 text-amber-800 text-center border-1 border-gray-200">
                    <div className="flex items-center justify-center gap-1">
                        <span>🪙</span>
                        <span>清空獎</span>
                    </div>
                  </th>
                  <th className="p-3 text-center bg-gray-100 border-l border-gray-200 w-auto">
                    <span className="text-2xl text-gray-600 block">操作</span>
                  </th>
                </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
                {sortedStudents.map((student, idx) => {
                  const bal = bankData[student.id] || { gold: 0, silver: 0, bronze: 0 };
                  let rankIcon = idx < 3 ? ["🥇","🥈","🥉"][idx] : idx + 1;
                  
                  return (
                    <tr key={student.id} className="hover:bg-blue-50 transition duration-150 group">
                      <td className="p-3 text-center text-3xl font-black text-gray-400 sticky left-0 bg-white group-hover:bg-blue-50 z-10">{rankIcon}</td>
                      <td className="p-3 text-center text-2xl font-bold text-gray-600 sticky left-[80px] bg-white group-hover:bg-blue-50 z-10">{student.id}</td>
                      <td className="p-3 text-2xl font-bold text-gray-800 sticky left-[176px] bg-white group-hover:bg-blue-50 z-10 border-r-2 border-gray-300 shadow-[2px_0_5px_rgba(0,0,0,0.1)] whitespace-nowrap">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <span>{student.name[0] + 'O' + student.name.slice(2)}</span>
                            {bal.claimedSemesters?.[selectedSemester] && (
                                <span title="本學期已領過清空獎金幣" className="text-xl inline-block">🪙</span>
                            )}
                        </div>
                      </td>                      
                      <td className="p-2 text-center bg-yellow-50/30">
                        <input type="number" value={bal.gold || 0} onChange={(e)=>handleInputChange(student.id, 'gold', e.target.value)} disabled={authMode!=='ADMIN'} 
                          className="w-24 text-center text-3xl font-bold text-yellow-600 bg-transparent border-b-2 border-transparent focus:border-yellow-500 outline-none hover:bg-white/50 rounded" />
                      </td>
                      <td className="p-2 text-center bg-gray-50/30 border-l border-gray-100">
                        <input type="number" value={bal.silver || 0} onChange={(e)=>handleInputChange(student.id, 'silver', e.target.value)} disabled={authMode!=='ADMIN'} 
                          className="w-24 text-center text-3xl font-bold text-gray-600 bg-transparent border-b-2 border-transparent focus:border-gray-500 outline-none hover:bg-white/50 rounded" />
                      </td>
                      <td className="p-2 text-center bg-orange-50/30 border-l border-gray-100">
                        <input type="number" value={bal.bronze || 0} onChange={(e)=>handleInputChange(student.id, 'bronze', e.target.value)} disabled={authMode!=='ADMIN'} 
                          className="w-24 text-center text-3xl font-bold text-orange-700 bg-transparent border-b-2 border-transparent focus:border-orange-500 outline-none hover:bg-white/50 rounded" />
                      </td>
                      <td className="p-2 text-center border-1 border-gray-100">
                        <button
                          type="button"
                          onClick={() => {
                            if (!toggleClaimedSemester) {
                              alert("【錯誤】toggleClaimedSemester 函式尚未傳入此視窗！");
                              return;
                            }
                            const sem = selectedSemester || 'default';
                            if (useBankServer) {
                              jg82BankRequest('mark-semester',{studentId:student.id,academicYear:selectedAcademicYear,semesterId:sem},teacherUser())
                                .catch(error=>alert(error.message));
                            } else {
                              toggleClaimedSemester(student.id, sem);
                            }
                          }}
                          className={`px-3 py-1 rounded-full text-base font-bold transition-all flex items-center justify-center mx-auto gap-1.5 border cursor-pointer active:scale-95 ${
                            bal.claimedSemesters?.[selectedSemester || 'default']
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-400 hover:bg-emerald-200' 
                              : 'bg-amber-100 text-amber-800 border-amber-400 hover:bg-amber-200 shadow-sm'
                          }`}
                          title="點擊切換：本學期是否已領過清空獎金幣"
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${bal.claimedSemesters?.[selectedSemester || 'default'] ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                          <span>{bal.claimedSemesters?.[selectedSemester || 'default'] ? '已領取' : '未領取'}</span>
                        </button>
                      </td>
                      <td className="p-2 flex justify-center items-center gap-2 border-l border-gray-100">
                          <div className="flex gap-2">
                            <button onClick={() => handleExchange(student.id, 'B2S')} className="w-12 h-12 rounded-full shadow-md flex items-center justify-center bg-gray-200 hover:bg-gray-300 border-2 border-gray-400 text-gray-700 active:scale-95 transition" title="100銅 換 1銀"><RotateCw className="w-7 h-7"/></button>
                            <button onClick={() => handleExchange(student.id, 'S2G')} className="w-12 h-12 rounded-full shadow-md flex items-center justify-center bg-yellow-100 hover:bg-yellow-200 border-2 border-yellow-400 text-yellow-700 active:scale-95 transition" title="10銀 換 1金"><RotateCw className="w-7 h-7"/></button>
                          </div>
                          {authMode === 'ADMIN' && (
                              <>
                                <div className="w-[2px] h-10 bg-gray-300 mx-2"></div>
                                <button onClick={() => onUpdateBalance(student.id, 0, 0, 10)} className="w-12 h-12 rounded-full bg-blue-100 hover:bg-blue-200 text-blue-700 font-black text-3xl flex items-center justify-center shadow-sm" title="增加銅幣">+</button>
                                <button onClick={() => onUpdateBalance(student.id, 0, 0, -10)} className="w-12 h-12 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-600 font-black text-3xl flex items-center justify-center shadow-sm" title="減少銅幣">-</button>
                                <button onClick={() => handleResetAll(student.id)} className="p-2 ml-2 bg-red-100 text-red-600 rounded-lg hover:bg-red-200 transition shadow-sm" title="單人歸零"><Eraser className="w-7 h-7"/></button>
                              </>
                          )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        {authMode === 'ADMIN' && (
            <div className="p-4 bg-gray-100 border-t flex justify-start">
                 <button onClick={handleResetClass} className="px-6 py-2 bg-red-600 text-white rounded font-bold hover:bg-red-700 flex items-center gap-2 text-xl shadow-md">⚠️ 期末全班歸零</button>
            </div>
        )}
      </div>
    </div>
  );
};

const useDailySettlements = (db, isAuthReady, isOffline) => {
    const [settlements, setSettlements] = useState({});
    const [settlementsReady, setSettlementsReady] = useState(false);
    const [settlementsError, setSettlementsError] = useState(false);
    const [settlementDisplayReady, setSettlementDisplayReady] = useState(false);
    useEffect(() => {
        if (isOffline) return;
        if (!isAuthReady || !db) return;
        setSettlementDisplayReady(false);
        const q = query(collection(db, getDailySettlementPath()));
        const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
            if (isJg83 && snapshot.metadata.fromCache) return;
            if (!isJg83) setSettlementDisplayReady(!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites);
            const data = {}; 
            snapshot.docs.forEach(doc => { data[doc.id] = doc.data(); }); 
            setSettlements(data);
            setSettlementsReady(true);
        }, (e) => {
            console.error("Daily Settlements sync error:", e);
            setSettlementsReady(false);
            setSettlementsError(true);
            setSettlementDisplayReady(false);
        });
        return () => unsubscribe();
    }, [isAuthReady, db, isOffline]);
    return { settlements, settlementsReady, settlementsError, settlementDisplayReady };
};

const CustomAlert = ({ message, onClose, puzzleView }) => (
    <div className={`fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999] p-4 ${puzzleView ? 'jg82-notice' : ''}`}
         role={puzzleView ? 'alertdialog' : undefined} aria-modal={puzzleView || undefined} aria-label={puzzleView ? '通知' : undefined}>
        <div className="bg-white rounded-xl shadow-2xl p-8 w-full max-w-lg transform transition-all duration-300 scale-100"> 
            <h3 className="text-4xl font-semibold text-gray-800 mb-4">通知</h3> 
            <p className="text-3xl text-gray-600 mb-6 whitespace-pre-wrap">{message}</p> 
            <button onClick={onClose} className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition duration-150 ease-in-out font-medium text-4xl">確定</button> 
        </div> 
    </div> 
);

const LoginScreen = ({ onAdminLogin, onGuestLogin, isLoading, errorMsg, className, initialMode = 'GUEST' }) => {
  const [email, setEmail] = useState(''); 
  const [password, setPassword] = useState(''); 
  const [mode, setMode] = useState(initialMode); 
  const handleAdminSubmit = (e) => { e.preventDefault(); onAdminLogin(email, password); }; 
  return ( 
      <div className="fixed inset-0 bg-[#F0F8FF] flex items-center justify-center z-[10000]"> 
          <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md border border-blue-100"> 
              <div className="text-center mb-8"> 
                  <h1 className="text-4xl font-bold text-gray-800 mb-2 tracking-wide">{className}作業表</h1>
                  <p className="text-gray-400 text-xl font-medium">請選擇您的身分</p> 
              </div> 
              <div className="flex bg-gray-100 p-1 rounded-xl mb-6"> 
                  <button onClick={() => setMode('GUEST')} className={`flex-1 py-2 rounded-lg text-xl font-bold transition-all ${mode === 'GUEST' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}>學生/家長</button> 
                  <button onClick={() => setMode('ADMIN')} className={`flex-1 py-2 rounded-lg text-xl font-bold transition-all ${mode === 'ADMIN' ? 'bg-white shadow text-red-600' : 'text-gray-500 hover:text-gray-700'}`}>老師 (管理員)</button> 
              </div> 
              {mode === 'ADMIN' ? ( 
                  <form onSubmit={handleAdminSubmit} className="space-y-4 animate-fade-in"> 
                      <div><label className="block text-gray-600 text-lg font-bold mb-1">Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" className="w-full px-4 py-3 text-xl border-2 border-gray-200 rounded-xl focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition-all" autoFocus /></div> 
                      <div><label className="block text-gray-600 text-lg font-bold mb-1">密碼</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="請輸入密碼" className="w-full px-4 py-3 text-xl border-2 border-gray-200 rounded-xl focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition-all" /></div> 
                      {errorMsg && (<p className="text-red-500 text-lg font-bold">{errorMsg}</p>)} 
                      <button type="submit" disabled={isLoading} className={`w-full py-3 rounded-xl text-white text-2xl font-bold shadow-lg transition-transform active:scale-95 flex items-center justify-center gap-2 ${isLoading ? 'bg-gray-400 cursor-wait' : 'bg-red-500 hover:bg-red-600'}`}>{isLoading ? '驗證中...' : <><Key className="w-6 h-6" /> 管理員登入</>}</button> 
                  </form> 
              ) : ( 
                  <div className="space-y-6 animate-fade-in"> 
                      <div className="bg-blue-50 p-4 rounded-xl text-blue-800 text-lg"><p className="font-bold flex items-center gap-2"><Shield className="w-5 h-5"/> 訪客模式說明：</p><p className="mt-1">您可以查看所有作業進度，但無法修改作業名稱或刪除紀錄。</p></div> 
                      <button onClick={onGuestLogin} disabled={isLoading} className={`w-full py-3 rounded-xl text-white text-2xl font-bold shadow-lg transition-transform active:scale-95 flex items-center justify-center gap-2 ${isLoading ? 'bg-gray-400 cursor-wait' : 'bg-blue-500 hover:bg-blue-600'}`}>{isLoading ? '進入中...' : <><User className="w-6 h-6" /> 進入系統</>}</button> 
                  </div> 
              )} 
              <div className="mt-8 text-center text-gray-400 text-lg">系統版本：{VERSION}</div> 
          </div> 
      </div> 
  ); 
};

const AllMissingAssignmentsModal = ({ students, allAssignmentsByDate, onClose, selectedAcademicYear, embedded = false }) => {
    const now = new Date();
    const firstDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const [startDate, setStartDate] = useState(firstDay);
    const [endDate, setEndDate] = useState(getTodayDate());
    const [legacyItemKeys, setSelectedItemKeys] = useState(new Set());
    const [legacyStudentIds, setSelectedStudentIds] = useState(new Set());
    const [onlyMissing, setOnlyMissing] = useState(false);
    const [excludedItems, setExcludedItems] = useState(new Set());
    const [excludedStudents, setExcludedStudents] = useState(new Set());
    const detailKey = (studentId, detail) => isJg83
        ? `${studentId}-${detail.date}-${detail.assignment}`
        : JSON.stringify([String(studentId), detail.date, detail.id ?? detail.assignment]);
    const byDate = (a,b) => a.date.localeCompare(b.date) || a.assignment.localeCompare(b.assignment, 'zh-TW');
    const dateText = date => {
        const parts = String(date).split('-');
        return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : date;
    };
    const maskName = name => String(name ?? '').length > 1
        ? String(name)[0] + 'O' + String(name).slice(2) : String(name ?? '');
    const seatText = id => String(id).padStart(2,'0');


    const allMissingData = useMemo(() => {
        const stats = students.map(s => ({ id: s.id, name: s.name, missingCount: 0, missingDetails: [] }));
        Object.keys(allAssignmentsByDate)
            .filter(date => (!startDate || date >= startDate) && (!endDate || date <= endDate))
            .forEach(date => {
                (allAssignmentsByDate[date] || []).forEach(assignment => {
            if (assignment.submissionStatus) {
              students.forEach((student, index) => {
                if (assignment.submissionStatus[student.id] === false) {
                  stats[index].missingCount += 1;
                  stats[index].missingDetails.push({ date, assignment: assignment.assignmentName, id:assignment.id });
                }
              });
            }
          });
        });
        if (isJg83) return stats.filter(s => s.missingCount > 0).sort((a, b) => b.missingCount - a.missingCount);
        return stats.sort((a,b)=>Number(a.id)-Number(b.id)).map(student=>({
            ...student, missingDetails:student.missingDetails.sort(byDate),
        }));
    }, [allAssignmentsByDate, students, startDate, endDate]);

    const visibleStudents = !isJg83 && onlyMissing ? allMissingData.filter(s=>s.missingCount>0) : allMissingData;
    const selectedItemKeys = isJg83 ? legacyItemKeys : new Set(allMissingData.flatMap(s=>
        s.missingDetails.map(d=>detailKey(s.id,d)).filter(key=>!excludedItems.has(key))));
    const selectedStudentIds = isJg83 ? legacyStudentIds : new Set(allMissingData.map(s=>s.id).filter(id=>!excludedStudents.has(id)));

    useEffect(() => {
        if (!isJg83) return;
        const newKeys = new Set();
        const newStudentIds = new Set();
        allMissingData.forEach(s => {
            newStudentIds.add(s.id);
            s.missingDetails.forEach(d => {
                newKeys.add(`${s.id}-${d.date}-${d.assignment}`);
            });
        });
        setSelectedItemKeys(newKeys);
        setSelectedStudentIds(newStudentIds);
    }, [allMissingData]);

    const toggleItem = (key) => {
        if (!isJg83) {
            setExcludedItems(prev=>{const next=new Set(prev);if(next.has(key))next.delete(key);else next.add(key);return next;});
            return;
        }
        const next = new Set(selectedItemKeys);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        setSelectedItemKeys(next);
    };

    const toggleStudent = (studentId) => {
        if (!isJg83) {
            setExcludedStudents(prev=>{const next=new Set(prev);if(next.has(studentId))next.delete(studentId);else next.add(studentId);return next;});
            return;
        }
        const next = new Set(selectedStudentIds);
        if (next.has(studentId)) next.delete(studentId);
        else next.add(studentId);
        setSelectedStudentIds(next);
    };

    const toggleAllStudents = () => {
        if (selectedStudentIds.size === allMissingData.length) {
            setSelectedStudentIds(new Set());
        } else {
            setSelectedStudentIds(new Set(allMissingData.map(s => s.id)));
        }
    };

    // 列印專用：使用獨立視窗，避免主畫面的 fixed / vh 造成空白頁或裁切。
    const handlePrint = () => {
        const validStudents = visibleStudents
            .filter(student => selectedStudentIds.has(student.id))
            .map(student => ({
                ...student,
                itemsToPrint: student.missingDetails
                    .filter(d => selectedItemKeys.has(detailKey(student.id,d)))
                    .sort(isJg83 ? (a,b)=>a.assignment.localeCompare(b.assignment,'zh-TW')||a.date.localeCompare(b.date) : byDate)
            }))
            .filter(student => !isJg83 || student.itemsToPrint.length > 0)
            .sort((a, b) => Number(a.id) - Number(b.id));

        if (!validStudents.length) {
            window.alert('請先勾選至少一位學生及其要列印的作業。');
            return;
        }
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            window.alert('瀏覽器封鎖了列印視窗，請允許此網站開啟彈出式視窗後重試。');
            return;
        }
        const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
        const dateRange = `${startDate ? startDate.replace(/-/g, '/') : ''} - ${endDate ? endDate.replace(/-/g, '/') : ''}`;
        const studentHtml = validStudents.map(student => {
            const maskedName = maskName(student.name);
            const heading = isJg83 ? maskedName : `${student.id}號 ${maskedName}`;
            const itemsHtml = student.itemsToPrint.map(detail => isJg83
                ? `<div class="item"><span class="check"></span><span class="item-text"><strong>${escapeHtml(detail.assignment)}</strong> <small>(${escapeHtml(dateText(detail.date))})</small></span></div>`
                : `<div class="item"><span class="check"></span><span class="item-text"><small>${escapeHtml(dateText(detail.date))}</small><strong>${escapeHtml(detail.assignment)}</strong></span></div>`).join('');
            return `<section class="student-source" data-name="${escapeHtml(heading)}" data-count="${student.itemsToPrint.length}"
                data-empty="${student.missingCount ? '本次無列印項目' : '本區間所有作業皆已完成'}">
                <div class="item-source">${itemsHtml}</div></section>`;
        }).join('');
        // 使用實際列印寬度測量每列高度，長清單拆頁但不縮小原本字體或間距。
        const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8" />
        <title>未完成作業清單</title><style>
        @page { size: A4 portrait; margin: 10mm; }
        * { box-sizing: border-box; }
        html,body { margin:0; padding:0; color:#000; background:#fff; font-family: Arial, 'Microsoft JhengHei', sans-serif; }
        .print-page { width:190mm; min-height:277mm; height:277mm; display:flex; flex-direction:column; justify-content:flex-start; break-after:page; page-break-after:always; overflow:hidden; }
        .print-page:last-child { break-after:auto; page-break-after:auto; }
        .student-card { border:2px solid #000; border-radius:14px; padding:14px 20px; display:flex; flex-direction:column; background:white; min-height:0; }
        .student-card.half { height:136mm; flex:none; }
        .student-card.full { height:277mm; flex:none; }
        .student-card.continuation { height:277mm; flex:none; }
        .heading { border-bottom:2px solid #9ca3af; padding-bottom:8px; margin-bottom:12px; }
        .heading-line { display:flex; align-items:center; justify-content:space-between; gap:10px; }
        .heading-title { font-size:36px; font-weight:900; }
        .heading-count { font-size:30px; font-weight:700; white-space:nowrap; }
        .date-range { font-size:20px; font-weight:700; color:#666; margin-top:4px; }
        .items { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); column-gap:24px; row-gap:8px; align-content:start; }
        .item { display:flex; align-items:flex-start; line-height:1.25; min-width:0; font-size:16px; }
        .check { width:20px; height:20px; border:2px solid #000; margin-right:8px; margin-top:2px; flex-shrink:0; }
        .item-text { min-width:0; overflow-wrap:anywhere; }
        .item strong { font-size:16px; font-weight:700; }
        .item small { font-size:14px; color:#555; font-weight:600; white-space:normal; }
        ${!isJg83 ? '.items{flex:none;column-gap:14px}.item-text{display:flex;align-items:baseline;gap:6px}.item small{white-space:nowrap;flex:none;color:#222}.item strong{min-width:0}.empty-items{grid-column:1/-1;font-size:18px;font-weight:600;padding:8px 0}' : ''}
        .signature { margin-top:auto; padding-top:8px; border-top:2px solid #e5e7eb; display:flex; justify-content:flex-end; }
        .signature span { font-size:24px; font-weight:700; border-bottom:2px solid #000; padding:0 16px 4px; min-width:220px; }
        .cut { height:5mm; display:flex; align-items:center; gap:10px; font-size:14px; color:#666; letter-spacing:2px; white-space:nowrap; }
        .cut:before,.cut:after { content:''; flex:1; border-top:1px dashed #999; }
        #source { position:absolute; left:-10000px; top:0; width:190mm; }
        #measure { position:absolute; left:-10000px; top:0; width:190mm; }
        @media screen { body { background:#ddd; } .print-page { margin:12px auto; background:white; box-shadow:0 2px 6px #aaa; } }
        @media print { #source,#measure { display:none!important; } .print-page { margin:0; box-shadow:none; } }
        </style></head><body><div id="source">${studentHtml}</div><div id="measure"></div><main id="pages"></main>
        <script>
        (function(){
            const sources = Array.from(document.querySelectorAll('.student-source'));
            const measure = document.getElementById('measure');
            const pagesRoot = document.getElementById('pages');
            const dateRange = ${JSON.stringify(dateRange)};
            const pageHeight = 277 * 96 / 25.4;
            const halfHeight = 136 * 96 / 25.4;
            const cutHeight = 5 * 96 / 25.4;
            const makeCard = (source, items, size, first, last) => {
                const card = document.createElement('div');
                card.className = 'student-card ' + size;
                const heading = document.createElement('div');
                heading.className='heading';
                const line=document.createElement('div');line.className='heading-line';
                const title=document.createElement('span');title.className='heading-title';title.textContent=source.dataset.name+' 訂正作業清單'+(first?'':'（續）');
                const count=document.createElement('span');count.className='heading-count';count.textContent='共 '+source.dataset.count+' 項';
                const range=document.createElement('div');range.className='date-range';range.textContent='(統計日期：'+dateRange+')';
                line.append(title,count);heading.append(line,range);
                const grid=document.createElement('div'); grid.className='items';
                items.forEach(item=>grid.appendChild(item.cloneNode(true)));
                if(items.length===0){const empty=document.createElement('span');empty.className='empty-items';empty.textContent=source.dataset.empty;grid.appendChild(empty);}
                card.append(heading,grid);
                if(last){const sig=document.createElement('div');sig.className='signature';sig.innerHTML='<span>家長簽章：</span>';card.appendChild(sig);}
                return card;
            };
            const fits = (source, items, size, first, last) => {
                measure.innerHTML='';
                const card=makeCard(source,items,size,first,last);
                measure.appendChild(card);
                const grid=card.querySelector('.items');
                const head=card.querySelector('.heading');
                const sig=card.querySelector('.signature');
                const available=${isJg83
                    ? "(size==='half'?halfHeight:pageHeight)-28-4-head.getBoundingClientRect().height-(sig?sig.getBoundingClientRect().height:0)-8"
                    : "card.getBoundingClientRect().bottom - grid.getBoundingClientRect().top - parseFloat(getComputedStyle(card).paddingBottom) - parseFloat(getComputedStyle(card).borderBottomWidth) - (sig?sig.getBoundingClientRect().height:0)"};
                return grid.getBoundingClientRect().height <= available+1;
            };
            const segments=[];
            sources.forEach(source=>{
                const items=Array.from(source.querySelectorAll('.item'));
                if(fits(source,items,'half',true,true)) {
                    segments.push({source,items,size:'half',first:true,last:true});
                } else if(fits(source,items,'full',true,true)) {
                    segments.push({source,items,size:'full',first:true,last:true});
                } else {
                    let pos=0,first=true;
                    while(pos<items.length){
                        let low=1,high=items.length-pos,best=0;
                        while(low<=high){
                            const mid=Math.floor((low+high)/2);
                            const slice=items.slice(pos,pos+mid);
                            const last=pos+mid===items.length;
                            if(fits(source,slice,'full',first,last)){best=mid;low=mid+1;}else high=mid-1;
                        }
                        if(best===0){ throw new Error('單筆作業內容過長，無法完整排入 A4。'); }
                        segments.push({source,items:items.slice(pos,pos+best),size:'full',first,last:pos+best===items.length});
                        pos+=best;first=false;
                    }
                }
            });
            let pending=null;
            const addPage=(cards)=>{
                const page=document.createElement('div');page.className='print-page';
                cards.forEach((seg,i)=>{
                    if(i===1){const cut=document.createElement('div');cut.className='cut';cut.textContent='✂ 請沿虛線裁切 ✂';page.appendChild(cut);}
                    page.appendChild(makeCard(seg.source,seg.items,seg.size,seg.first,seg.last));
                });
                pagesRoot.appendChild(page);
            };
            segments.forEach(seg=>{
                if(seg.size==='half'){
                    if(pending){addPage([pending,seg]);pending=null;}
                    else pending=seg;
                } else {
                    if(pending){addPage([pending]);pending=null;}
                    addPage([seg]);
                }
            });
            if(pending)addPage([pending]);
            document.getElementById('source').remove();measure.remove();
            window.setTimeout(()=>{window.focus();window.print();},300);
        })();
        </script></body></html>`;
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
    };

    if (!isJg83) {
        const missingStudents = allMissingData.filter(s=>s.missingCount>0).length;
        const missingItems = allMissingData.reduce((sum,s)=>sum+s.missingCount,0);
        const printCount = visibleStudents.filter(s=>selectedStudentIds.has(s.id)).length;
        const compactReport = (
            <section className={`jg82-report${embedded?'':' jg82-report-standalone'}`}>
                <header className="jg82-report-heading">
                    <div>
                        <h3>未完成作業總表</h3>
                        <p>目前區間 {startDate || '不限'} 至 {endDate || '不限'}　｜　{missingStudents} 人未完成・共 {missingItems} 項</p>
                    </div>
                    <div className="jg82-report-tools">
                        <button type="button" className="jg82-report-primary" onClick={handlePrint} disabled={!printCount}>
                            <Printer size={18} aria-hidden="true"/> 列印所選名單（{printCount}人）
                        </button>
                        {!embedded && <button type="button" onClick={onClose}>關閉</button>}
                    </div>
                </header>
                <div className="jg82-report-filters">
                    <div className="jg82-report-tools">
                        <label>從 <input aria-label="開始日期" type="date" value={startDate} max={endDate || undefined} onChange={e=>setStartDate(e.target.value)}/></label>
                        <label>到 <input aria-label="結束日期" type="date" value={endDate} min={startDate || undefined} onChange={e=>setEndDate(e.target.value)}/></label>
                        <button type="button" onClick={()=>{setStartDate('');setEndDate(getTodayDate());}}>重設區間</button>
                    </div>
                    <div className="jg82-report-tools" aria-label="學生顯示篩選">
                        <button type="button" aria-pressed={!onlyMissing} onClick={()=>setOnlyMissing(false)}>全部學生</button>
                        <button type="button" aria-pressed={onlyMissing} onClick={()=>setOnlyMissing(true)}>僅未完成學生</button>
                    </div>
                </div>
                <div className="jg82-report-picker">
                    <div>
                        <strong>列印學生（{selectedStudentIds.size}/{allMissingData.length}）</strong>
                        <div className="jg82-report-tools">
                            <button type="button" onClick={()=>setExcludedStudents(new Set())}>全選</button>
                            <button type="button" onClick={()=>setExcludedStudents(new Set(allMissingData.map(s=>s.id)))}>清除</button>
                        </div>
                    </div>
                    <div className="jg82-report-seats">
                        {allMissingData.map(student=><label key={student.id} data-selected={selectedStudentIds.has(student.id)}>
                            <input type="checkbox" checked={selectedStudentIds.has(student.id)} onChange={()=>toggleStudent(student.id)}
                                aria-label={`選取 ${student.id} 號學生`}/>
                            <span>{seatText(student.id)} {maskName(student.name)}</span>
                        </label>)}
                    </div>
                </div>
                <div className="jg82-report-table-wrap">
                    <table className="jg82-report-table">
                        <colgroup><col className="jg82-report-print-col"/><col className="jg82-report-person-col"/><col className="jg82-report-count-col"/><col/></colgroup>
                        <thead><tr><th scope="col">列印</th><th scope="col">座號／姓名</th><th scope="col">缺交數</th>
                            <th scope="col">未完成作業明細 <small>依日期排列・可逐項取消列印</small></th></tr></thead>
                        <tbody>
                            {visibleStudents.map(student=><tr key={student.id} data-selected={selectedStudentIds.has(student.id)}>
                                <td><input type="checkbox" aria-label={`列印 ${student.id} 號`} checked={selectedStudentIds.has(student.id)}
                                    onChange={()=>toggleStudent(student.id)}/></td>
                                <td className="jg82-report-person"><small>{seatText(student.id)}</small>{maskName(student.name)}</td>
                                <td><span className="jg82-report-count" data-zero={!student.missingCount}>{student.missingCount}</span></td>
                                <td><div className="jg82-report-details">
                                    {student.missingDetails.length ? student.missingDetails.map(detail=>{
                                        const key = detailKey(student.id,detail);
                                        const checked = selectedItemKeys.has(key);
                                        return <label key={key} data-selected={checked} className="jg82-report-detail">
                                            <input type="checkbox" checked={checked} onChange={()=>toggleItem(key)}
                                                aria-label={`${student.id} 號 ${dateText(detail.date)} ${detail.assignment}`}/>
                                            <time dateTime={detail.date}>{dateText(detail.date)}</time>
                                            <span>{detail.assignment}</span>
                                        </label>;
                                    }) : <span className="jg82-report-done">✓ 全部完成</span>}
                                </div></td>
                            </tr>)}
                            {!visibleStudents.length && <tr><td colSpan={4} className="jg82-report-empty">此區間內全班皆已完成所有作業！</td></tr>}
                        </tbody>
                    </table>
                </div>
                <footer className="jg82-report-footer">
                    <span>顯示 {visibleStudents.length} / {allMissingData.length} 人</span>
                    <span>日期在前，作業名稱在後；取消勾選僅影響列印。</span>
                </footer>
            </section>
        );
        return embedded ? compactReport : <div className="jg82-report-backdrop">{compactReport}</div>;
    }

    const report = (
            <div className={embedded ? "jg82-embedded-report" : "bg-white rounded-2xl shadow-2xl p-6 w-full max-w-6xl h-[90vh] flex flex-col border border-gray-200 print:hidden"}>
                <div className="flex justify-between items-center mb-4 border-b pb-4">
                    <div className="flex flex-col gap-1">
                        {!embedded && <h3 className="text-4xl font-bold text-gray-800 flex items-center">
                            <AlertCircle className="w-10 h-10 text-red-500 mr-3" />未完成作業總表
                        </h3>}
                        <p className="text-gray-500 text-xl font-bold ml-13">目前顯示區間：{startDate || '不限'} 至 {endDate || '今天'}</p>
                    </div>
                    <div className="flex gap-3">
                        <button onClick={handlePrint} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-xl font-bold transition shadow-sm">
                            <Printer className="w-6 h-6"/> 列印所選名單 ({selectedStudentIds.size}人)
                        </button>
                        {!embedded && <button onClick={onClose} className="text-gray-500 hover:text-gray-800 transition p-2 rounded-full bg-gray-100">
                            <X className="w-8 h-8" />
                        </button>}
                    </div>
                </div>

                <div className="bg-blue-50 p-4 rounded-xl mb-3 flex items-center gap-6 border border-blue-100">
                    <div className="flex items-center gap-3">
                        <label className="text-2xl font-black text-blue-800">從：</label>
                        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="p-2 text-2xl border-2 border-blue-200 rounded-lg font-bold focus:ring-blue-500 outline-none" />
                    </div>
                    <div className="flex items-center gap-3">
                        <label className="text-2xl font-black text-blue-800">到：</label>
                        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="p-2 text-2xl border-2 border-blue-200 rounded-lg font-bold focus:ring-blue-500 outline-none" />
                    </div>
                    <button onClick={() => { setStartDate(''); setEndDate(getTodayDate()); }} className="text-xl font-bold text-blue-600 hover:underline">重設區間</button>
                </div>

                {allMissingData.length > 0 && (
                    <div className="bg-gray-50 p-3 rounded-xl mb-4 border border-gray-200 flex flex-wrap items-center gap-2">
                        <div className="flex items-center mr-3">
                            <button 
                                onClick={toggleAllStudents} 
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-lg font-bold transition shadow-sm"
                            >
                                {selectedStudentIds.size === allMissingData.length ? '取消全選學生' : '全選所有學生'}
                            </button>
                            <span className="text-base text-gray-500 ml-2 font-bold">(勾選要列印的學生)</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {allMissingData.map(s => {
                                const isChecked = selectedStudentIds.has(s.id);
                                return (
                                    <label 
                                        key={s.id} 
                                        className={`flex items-center gap-1.5 px-3 py-1 rounded-lg border-2 cursor-pointer transition select-none text-lg font-bold ${
                                            isChecked ? 'bg-blue-100 border-blue-500 text-blue-900' : 'bg-white border-gray-300 text-gray-400'
                                        }`}
                                    >
                                        <input 
                                            type="checkbox" 
                                            checked={isChecked} 
                                            onChange={() => toggleStudent(s.id)}
                                            className="w-5 h-5 accent-blue-600"
                                        />
                                        <span>{s.id}.{s.name[0]}O{s.name.slice(2)}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="flex-1 overflow-auto">
                    {allMissingData.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-gray-400">
                            <Check className="w-24 h-24 mb-4 text-green-400" />
                            <p className="text-4xl font-bold text-green-600">此區間內全班皆已完成所有作業！</p>
                        </div>
                    ) : (
                        <table className="min-w-full divide-y divide-gray-300">
                            <thead className="bg-gray-100 sticky top-0 z-10">
                                <tr>
                                    <th className="px-4 py-4 text-2xl font-bold text-gray-700 w-24 text-center border-r border-gray-300">列印</th>
                                    <th className="px-4 py-4 text-2xl font-bold text-gray-700 w-24 text-center border-r border-gray-300">座號</th>
                                    <th className="px-4 py-4 text-2xl font-bold text-gray-700 w-32 text-center border-r border-gray-300">姓名</th>
                                    <th className="px-4 py-4 text-2xl font-bold text-gray-700 w-32 text-center border-r border-gray-300">缺交數</th>
                                    <th className="px-6 py-4 text-2xl font-bold text-gray-700 text-left">未完成項目明細 (可個別點選排除)</th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {allMissingData.map((student) => {
                                    const isStudentSelected = selectedStudentIds.has(student.id);
                                    return (
                                        <tr key={student.id} className={`transition duration-100 ${isStudentSelected ? 'hover:bg-red-50' : 'opacity-40 bg-gray-50'}`}>
                                            <td className="px-4 py-4 text-center border-r border-gray-200">
                                                <input 
                                                    type="checkbox" 
                                                    checked={isStudentSelected} 
                                                    onChange={() => toggleStudent(student.id)}
                                                    className="w-7 h-7 accent-blue-600 cursor-pointer"
                                                />
                                            </td>
                                            <td className="px-4 py-4 text-2xl text-gray-900 text-center border-r border-gray-200">{student.id}</td>
                                            <td className="px-4 py-4 text-2xl text-gray-900 font-bold text-center border-r border-gray-200">{student.name[0] + 'O' + student.name.slice(2)}</td>
                                            <td className="px-4 py-4 text-center border-r border-gray-200">
                                                <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-red-100 text-red-800 font-bold text-2xl">{student.missingCount}</span>
                                            </td>
                                            <td className="px-6 py-4 text-xl text-gray-700">
                                                <ul className="grid grid-cols-3 gap-x-4 list-disc list-inside">
                                                    {[...student.missingDetails]
                                                        .sort((a, b) => a.assignment.localeCompare(b.assignment, 'zh-TW') || a.date.localeCompare(b.date))
                                                        .map((detail, idx) => {
                                                            const itemKey = `${student.id}-${detail.date}-${detail.assignment}`;
                                                            const isChecked = selectedItemKeys.has(itemKey);
                                                            return (
                                                                <li 
                                                                    key={idx} 
                                                                    className={`flex items-center mb-1 cursor-pointer p-1 rounded transition-all ${isChecked ? 'bg-white' : 'opacity-30 bg-gray-100'}`} 
                                                                    onClick={() => toggleItem(itemKey)}
                                                                >
                                                                    <input 
                                                                        type="checkbox" 
                                                                        checked={isChecked} 
                                                                        readOnly 
                                                                        className="w-6 h-6 mr-2 cursor-pointer accent-blue-600"
                                                                    />
                                                                    <span className={`text-red-600 font-bold mr-2 ${!isChecked ? 'line-through' : ''}`}>
                                                                        {detail.assignment}
                                                                    </span>
                                                                    <span className="text-gray-400 text-lg">
                                                                        ({new Date(detail.date).toLocaleDateString('zh-TW', {month:'numeric', day:'numeric'})})
                                                                    </span>
                                                                </li>
                                                            );
                                                        })}
                                                </ul>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
    );
    return embedded ? report : (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[10000] p-4 print:p-0 print:block print:bg-white print:absolute print:inset-0 print:z-[20000]">
            {report}
        </div>
    );
};

const ConfirmationModal = ({ title, message, onConfirm, onCancel, confirmTitle, confirmColor, puzzleView }) => {
    const [isAltPressed, setIsAltPressed] = useState(false); 
    useEffect(() => { 
        const handleKeyDown = (e) => { if (e.key === 'Alt') setIsAltPressed(true); }; 
        const handleKeyUp = (e) => { if (e.key === 'Alt') setIsAltPressed(false); }; 
        const clearAlt = () => setIsAltPressed(false);
        window.addEventListener('keydown', handleKeyDown); window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', clearAlt);
        return () => { window.removeEventListener('keydown', handleKeyDown); window.removeEventListener('keyup', handleKeyUp); window.removeEventListener('blur', clearAlt); };
    }, []);
    if (puzzleView) {
        const confirm = event => {
            if (isAltPressed && event.altKey) onConfirm();
        };
        return (
            <div className="jg82-dialog-backdrop">
                <section role="alertdialog" aria-modal="true" aria-labelledby="jg82-delete-heading"
                         aria-describedby="jg82-delete-warning jg82-delete-key" className="jg82-delete-dialog">
                    <h3 id="jg82-delete-heading">{title}</h3>
                    <p id="jg82-delete-warning">{message}</p>
                    <p id="jg82-delete-key">按住 Alt 鍵並點選刪除按鈕。</p>
                    <div className="jg82-dialog-actions">
                        <button type="button" onClick={onCancel} autoFocus>取消（保留資料）</button>
                        <button type="button" onClick={confirm} disabled={!isAltPressed}>刪除{confirmTitle}</button>
                    </div>
                </section>
            </div>
        );
    }
    return ( 
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[9999] p-4"> 
            <div className="bg-white rounded-xl shadow-2xl p-8 w-full max-w-lg transform transition-all duration-300 scale-100"> 
                <h3 className="text-4xl font-bold text-gray-800 mb-4">{title}</h3><p className="text-3xl text-gray-600 mb-6">{message}</p> 
                <div className="flex justify-between gap-4 mt-6"><button onClick={onCancel} className="flex-1 bg-gray-300 text-gray-800 py-3 rounded-lg hover:bg-gray-400 transition duration-150 ease-in-out font-medium text-4xl">取消 (保留資料)</button><button onClick={() => { if (isAltPressed) { onConfirm(); } else { alert(`請按住 Alt 鍵，才能確認執行 ${confirmTitle} 操作！`); } }} disabled={!isAltPressed} className={`flex-1 text-white py-3 rounded-lg transition duration-150 ease-in-out font-medium text-4xl ${confirmColor} ${isAltPressed ? 'hover:brightness-110' : 'bg-red-400 cursor-not-allowed'}`}>{confirmTitle}</button></div><p className="mt-3 text-center text-red-500 text-3xl font-semibold opacity-0">請按住 **Alt 鍵** 才能啟用刪除按鈕！</p> 
            </div> 
        </div> 
    ); 
};

const getTodayDate = () => { const d = new Date(); const year = d.getFullYear(); const month = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0'); return `${year}-${month}-${day}`; };

const MISSING_COLOR_TIERS = [
  { min: 1, max: 3, colors: { bg: 'bg-[#BFDBFE]', border: 'border-[#BFDBFE]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '1-3項' },
  { min: 4, max: 6, colors: { bg: 'bg-[#BBF7D0]', border: 'border-[#BBF7D0]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '4-6項' },
  { min: 7, max: 9, colors: { bg: 'bg-[#FEF08A]', border: 'border-[#FEF08A]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '7-9項' },
  { min: 10, max: 12, colors: { bg: 'bg-[#FED7AA]', border: 'border-[#FED7AA]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '10-12項' },
  { min: 13, max: 15, colors: { bg: 'bg-[#FECDD3]', border: 'border-[#FECDD3]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '13-15項' },
  { min: 16, max: 18, colors: { bg: 'bg-[#E9D5FF]', border: 'border-[#E9D5FF]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '16-18項' },
  { min: 19, max: 21, colors: { bg: 'bg-[#7DD3FC]', border: 'border-[#7DD3FC]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '19-21項' },
  { min: 22, max: 24, colors: { bg: 'bg-[#86EFAC]', border: 'border-[#86EFAC]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '22-24項' },
  { min: 25, max: 27, colors: { bg: 'bg-[#FDE047]', border: 'border-[#FDE047]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '25-27項' },
  { min: 28, max: 30, colors: { bg: 'bg-[#FDBA74]', border: 'border-[#FDBA74]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '28-30項' },
  { min: 31, max: 33, colors: { bg: 'bg-[#FDA4AF]', border: 'border-[#FDA4AF]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '31-33項' },
  { min: 34, max: 36, colors: { bg: 'bg-[#D8B4FE]', border: 'border-[#D8B4FE]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '34-36項' },
  { min: 37, max: 39, colors: { bg: 'bg-[#38BDF8]', border: 'border-[#38BDF8]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '37-39項' },
  { min: 40, max: 42, colors: { bg: 'bg-[#4ADE80]', border: 'border-[#4ADE80]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '40-42項' },
  { min: 43, max: 45, colors: { bg: 'bg-[#FACC15]', border: 'border-[#FACC15]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '43-45項' },
  { min: 46, max: 48, colors: { bg: 'bg-[#FB923C]', border: 'border-[#FB923C]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '46-48項' },
  { min: 49, max: 51, colors: { bg: 'bg-[#FB7185]', border: 'border-[#FB7185]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '49-51項' },
  { min: 52, max: 54, colors: { bg: 'bg-[#C084FC]', border: 'border-[#C084FC]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '52-54項' },
  { min: 55, max: 57, colors: { bg: 'bg-[#0284C7]', border: 'border-[#0284C7]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '55-57項' },
  { min: 58, max: 60, colors: { bg: 'bg-[#16A34A]', border: 'border-[#16A34A]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '58-60項' },
  { min: 61, max: 63, colors: { bg: 'bg-[#CA8A04]', border: 'border-[#CA8A04]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '61-63項' },
  { min: 64, max: 66, colors: { bg: 'bg-[#EA580C]', border: 'border-[#EA580C]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '64-66項' },
  { min: 67, max: 69, colors: { bg: 'bg-[#E11D48]', border: 'border-[#E11D48]', text: 'text-white', countText: 'text-white' }, label: '67-69項' },
  { min: 70, max: 72, colors: { bg: 'bg-[#9333EA]', border: 'border-[#9333EA]', text: 'text-white', countText: 'text-white' }, label: '70-72項' },
  { min: 73, max: 75, colors: { bg: 'bg-[#1D4ED8]', border: 'border-[#1D4ED8]', text: 'text-white', countText: 'text-white' }, label: '73-75項' },
  { min: 76, max: 78, colors: { bg: 'bg-[#15803D]', border: 'border-[#15803D]', text: 'text-white', countText: 'text-white' }, label: '76-78項' },
  { min: 79, max: 81, colors: { bg: 'bg-[#A16207]', border: 'border-[#A16207]', text: 'text-white', countText: 'text-white' }, label: '79-81項' },
  { min: 82, max: 84, colors: { bg: 'bg-[#C2410C]', border: 'border-[#C2410C]', text: 'text-white', countText: 'text-white' }, label: '82-84項' },
  { min: 85, max: 87, colors: { bg: 'bg-[#BE123C]', border: 'border-[#BE123C]', text: 'text-white', countText: 'text-white' }, label: '85-87項' },
  { min: 88, max: 90, colors: { bg: 'bg-[#7E22CE]', border: 'border-[#7E22CE]', text: 'text-white', countText: 'text-white' }, label: '88-90項' },
  { min: 91, max: 93, colors: { bg: 'bg-[#D1D5DB]', border: 'border-[#D1D5DB]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '91-93項' },
  { min: 94, max: 96, colors: { bg: 'bg-[#9CA3AF]', border: 'border-[#9CA3AF]', text: 'text-[#111827]', countText: 'text-[#111827]' }, label: '94-96項' },
  { min: 97, max: 99, colors: { bg: 'bg-[#4B5563]', border: 'border-[#4B5563]', text: 'text-white', countText: 'text-white' }, label: '97-99項' },
  { min: 100, max: 102, colors: { bg: 'bg-[#27272A]', border: 'border-[#27272A]', text: 'text-white', countText: 'text-white' }, label: '100-102項' },
  { min: 103, max: Infinity, colors: { bg: 'bg-[#000000]', border: 'border-[#000000]', text: 'text-white', countText: 'text-white' }, label: '103項以上' },
];

const getMissingColorClasses = (count) => { if (count === 0) return { bg: 'bg-white', border: 'border-gray-200', text: 'text-gray-400', countText: 'text-gray-800' }; const tier = MISSING_COLOR_TIERS.find(t => count <= t.max); return tier ? tier.colors : MISSING_COLOR_TIERS[MISSING_COLOR_TIERS.length - 1].colors; };

const puzzleSectionPaths = {
    work: 'M9 4H6a2 2 0 0 0-2 2v14h16V6a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 13l2 2 5-5',
    overview: 'M4 5h7v6H4zM14 5h6v6h-6zM4 14h7v6H4zM14 14h6v6h-6z',
    palette: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z',
    month: 'M3 20h18M6 17v-5m4 5V8m4 9v-7m4 7V5',
};

const PuzzleSectionIcon = ({ section }) => (
    <svg className={`jg82-section-icon jg82-section-${section}`} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={puzzleSectionPaths[section]} />
    </svg>
);

const MissingColorExplanation = ({ puzzleView }) => {
  const legendTiers = MISSING_COLOR_TIERS.map(tier => ({ count: tier.label, classes: tier.colors }));
  return (
    <details className={puzzleView ? 'jg82-home-panel jg82-home-fold jg82-home-legend' : 'group mt-8 p-4 sm:p-6 bg-white rounded-xl shadow-xl border border-gray-200 shrink-0'}>
      <summary className="flex items-center cursor-pointer list-none text-2xl sm:text-4xl font-bold text-gray-800 min-h-12 [&::-webkit-details-marker]:hidden">
        {puzzleView ? <PuzzleSectionIcon section="palette" /> : <span aria-hidden="true" className="mr-3">🎨</span>}
        顏色分級說明
        {!puzzleView && <span aria-hidden="true" className="ml-auto text-2xl group-open:rotate-180">▼</span>}
      </summary>
      <div className="mt-6 grid grid-cols-5 gap-1 sm:gap-2">{legendTiers.map((item, index) => (<div key={index} className={`py-3 px-2 rounded-xl text-center cursor-default ${item.classes.bg} ${item.classes.border} border-2 border-b-[6px] flex items-center justify-center`}><p className={`text-xs sm:text-xl lg:text-2xl font-black ${item.classes.text} leading-tight`}>{item.count}</p></div>))}</div>
    </details>
  );
};

const MonthlyStudentStats = ({ monthlyStats, months, puzzleView }) => {
    const studentIds = useMemo(() => Object.keys(monthlyStats).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)), [monthlyStats]); 
    if (studentIds.length === 0) return null; 
    const colWidth = 100 / (months.length + 1);
    const Panel = isJg83 ? 'div' : 'details';

    return (
        <Panel className={puzzleView ? 'jg82-home-panel jg82-home-fold jg82-home-month' : 'mt-12 p-4 sm:p-6 bg-white rounded-xl shadow-xl border border-gray-200 max-w-full'}>
            {puzzleView ? (
                <summary><PuzzleSectionIcon section="month" />每月繳交狀況</summary>
            ) : !isJg83 ? (
                <summary className="cursor-pointer text-3xl font-bold text-gray-800 open:mb-4">📊 每月繳交狀況統計</summary>
            ) : (
                <h2 className="text-4xl font-extrabold text-gray-800 mb-6 flex items-center"><span className="text-5xl mr-3">📊</span><span className="text-4xl">每月繳交狀況統計</span></h2>
            )}
            <div className="w-full relative border border-gray-300 rounded-lg shadow-lg overflow-auto max-h-[80vh]">
                <table className="w-full divide-y divide-gray-300 table-fixed border-collapse">
                    <colgroup>
                        <col style={{ width: `${colWidth}%` }} />
                        {months.map(m => <col key={m.id} style={{ width: `${colWidth}%` }} />)}
                    </colgroup>
                    <thead className="bg-gray-100 sticky top-0 z-[60]">
                        <tr>
                            <th className="sticky top-0 left-0 z-[70] px-2 py-4 text-3xl font-semibold uppercase tracking-wider text-gray-700 w-24 border-r border-gray-300 bg-gray-100 shadow-sm">姓名</th>
                            {months.map(month => (
                                <th key={month.id} data-jg82-month={puzzleView ? month.id : undefined} className={`sticky top-0 z-[60] px-1 py-4 text-3xl font-semibold uppercase tracking-wider text-white ${month.color} break-words shadow-sm`}>{month.name}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                        {studentIds.map(studentId => { 
                            const studentData = monthlyStats[studentId]; 
                            if (!studentData) return null; 
                            return (
                                <tr key={studentId} className="hover:bg-gray-50 transition duration-100 group">
                                    <td className="sticky left-0 z-30 px-2 py-4 text-3xl font-semibold text-gray-900 border-r border-gray-300 text-center whitespace-nowrap bg-white group-hover:bg-gray-50 transition-colors shadow-[2px_0_5px_rgba(0,0,0,0.05)]">{studentData.studentName[0] + 'O' + studentData.studentName.slice(2)}</td>
                                    {months.map(month => { 
                                        const stats = studentData.monthStats[month.id]; 
                                        const hasMissing = stats.daysMissing > 0; 
                                        const hasLate = stats.daysLate > 0; 
                                        const hasTotal = stats.totalDays > 0; 
                                        const hasCompletedOnly = !hasMissing && !hasLate && hasTotal; 
                                        return (
                                            <td key={month.id} className={`px-1 py-4 text-center text-2xl sm:text-3xl ${hasMissing ? 'bg-red-100' : (hasLate ? 'bg-yellow-100' : (hasCompletedOnly ? 'bg-green-100' : 'bg-white'))}`}>
                                                {hasTotal ? (
                                                    <div className="flex flex-col items-center justify-center gap-1">
                                                        <span className="text-green-700 whitespace-nowrap">{puzzleView ? <span className="jg82-month-complete">完成：</span> : '完成:'}<span className="inline-block w-8 text-right">{stats.daysCompleted}</span></span>
                                                        <span className={`${hasLate ? 'font-bold text-yellow-600' : 'text-gray-400'} whitespace-nowrap`}>{puzzleView ? <span className="jg82-month-late">遲交：</span> : '遲交:'}<span className="inline-block w-8 text-right">{stats.daysLate}</span></span>
                                                        <span className={`${hasMissing ? 'font-bold text-red-600' : 'text-gray-400'} whitespace-nowrap`}>{puzzleView ? <span className="jg82-month-missing">缺交：</span> : '缺交:'}<span className="inline-block w-8 text-right">{stats.daysMissing}</span></span>
                                                    </div>
                                                ) : <span className="text-gray-300">-</span>}
                                            </td>
                                        ); 
                                    })}
                                </tr>
                            ); 
                        })}
                    </tbody>
                </table>
            </div>
        </Panel>
    ); 
};

const MissingDetailsModal = ({ onJump, student, missingStats, onClose, handleDeleteStudentGlobalData, auth, db, userId, allAssignmentsByDate, setAlertMessage, isOffline, authMode, updateBankBalance, setRewardState, puzzleView }) => {
    const [sortBy, setSortBy] = useState('date');
    const [selectedItemIds, setSelectedItemIds] = useState([]); 
    const stat = missingStats.find(s => s.id === student.id); 
    const hasMissingItems = stat && stat.missingCount > 0; 
    const { missingCount, name } = stat || { missingCount: 0, missingDetails: [], name: student.name }; 
    const colorClasses = getMissingColorClasses(missingCount); 
    const detailedMissingItems = useMemo(() => { 
        const items = []; 
        Object.keys(allAssignmentsByDate).forEach(date => { 
            (allAssignmentsByDate[date] || []).forEach(assignment => { 
                if (assignment.submissionStatus[student.id] === false) { 
                    items.push({ date: date, assignmentName: assignment.assignmentName, assignmentId: assignment.id, alreadyClaimed: assignment.makeupClaimed?.[student.id] === true }); 
                } 
            }); 
        });
        const compareName = (a, b) => a.assignmentName.localeCompare(b.assignmentName, 'zh-TW');
        const compareDate = (a, b) => a.date.localeCompare(b.date);
        return items.sort(!isJg83 && sortBy === 'date'
            ? (a, b) => compareDate(a, b) || compareName(a, b)
            : (a, b) => compareName(a, b) || compareDate(a, b));
    }, [allAssignmentsByDate, student.id, sortBy]);
    const numColumns = 4; 
    const columns = useMemo(() => { 
        if (detailedMissingItems.length === 0) return []; 
        const itemsPerColumn = Math.ceil(detailedMissingItems.length / numColumns); 
        return Array.from({ length: numColumns }, (_, colIndex) => { const start = colIndex * itemsPerColumn; return detailedMissingItems.slice(start, start + itemsPerColumn); }); 
    }, [detailedMissingItems]); 
    const handleToggleSelect = useCallback((assignmentId) => { setSelectedItemIds(prev => prev.includes(assignmentId) ? prev.filter(id => id !== assignmentId) : [...prev, assignmentId]); }, []); 
    const handleToggleSelectAll = useCallback(() => { if (selectedItemIds.length === detailedMissingItems.length) { setSelectedItemIds([]); } else { setSelectedItemIds(detailedMissingItems.map(item => item.assignmentId)); } }, [selectedItemIds.length, detailedMissingItems]); 
    const handleBatchDeleteSelectedItems = useCallback(async (e) => { 
        if (authMode !== 'ADMIN') return;
        if (selectedItemIds.length === 0) { alert("請先勾選至少一項要標記為『已補交』的作業紀錄。"); return; } 
        if (!e.ctrlKey && !e.metaKey) { return; } 
        setAlertMessage(null);

        if (!isJg83 && !isOffline) {
            if (!auth?.currentUser) {
                setAlertMessage('教師登入狀態已失效。');
                return;
            }
            try {
                const input = {action:'teacherBatch', studentId:student.id, assignmentIds:selectedItemIds};
                const {marked,grantedBronze} = jg82BankEnabled
                    ? await requestJg82Correction(input,auth.currentUser)
                    : await requestJg82FirestoreCorrection(db,input,{role:'teacher'});
                if (grantedBronze) setRewardState({ type: 'BRONZE' });
                setAlertMessage(`已完成 ${marked} 項作業，獲得 ${grantedBronze} 銅幣。`);
                setSelectedItemIds([]);
                onClose();
            } catch (error) {
                setAlertMessage(error.message);
            }
            return;
        }

        // 只對尚未領過獎勵的作業發放銅幣
        const unclaimedCount = selectedItemIds.filter(id => {
            const item = detailedMissingItems.find(d => d.assignmentId === id);
            return item && !item.alreadyClaimed;
        }).length;

        const bronzeReward = unclaimedCount * 10;
        if (bronzeReward > 0) {
            updateBankBalance(student.id, 0, 0, bronzeReward);
            setRewardState({ type: 'BRONZE' });
        }

        if (isOffline) { 
            setAlertMessage(`[離線模式] 成功將 ${selectedItemIds.length} 項作業標記為「已補交」（記憶體暫存）。`); 
            setSelectedItemIds([]); 
            onClose(); return; 
        } 
        try { 
            const path = getAssignmentCollectionPath(userId); 
            const batch = writeBatch(db); 
            const todayStr = new Date().toISOString().split('T')[0];
            selectedItemIds.forEach(assignmentId => { 
                const docRef = doc(db, path, assignmentId); 
                batch.set(docRef, { 
                    submissionStatus: { [student.id]: 'late' }, 
                    makeupClaimed: { [student.id]: true },
                    lateCompletedDate: { [student.id]: todayStr }
                }, { merge: true }); 
            }); 
            await batch.commit(); 
            setAlertMessage(`成功將 ${selectedItemIds.length} 項作業標記為「已補交」，獲得 ${bronzeReward} 銅幣。`); 
            setSelectedItemIds([]); 
            onClose(); 
        } catch (error) { console.error("Batch delete failed:", error); setAlertMessage("批次標記已訂正失敗。"); } 
    }, [auth, authMode, selectedItemIds, db, userId, student.id, onClose, setAlertMessage, isOffline, updateBankBalance, setRewardState, detailedMissingItems]);
    if (!hasMissingItems) return null; 
    const batchButtonTitle = authMode === 'ADMIN' ? "按住 Control (Ctrl/Cmd) 鍵並點擊以將選定的項目標記為已補交 (遲繳)" : undefined; 
    
    if (puzzleView) {
        const teacher = authMode === 'ADMIN';
        const cardColors = getMissingColorClasses(Math.max(stat.currentMissingCount, stat.legacyMissingCount));
        const accent = cardColors.bg.match(/#[0-9a-f]{6}/i)?.[0] ?? '#BFDBFE';
        return (
            <div className="jg82-dialog-backdrop">
                <section role="dialog" aria-modal="true" aria-labelledby="jg82-correction-heading"
                         className="jg82-correction-dialog" data-dark={cardColors.text === 'text-white'}
                         style={{ '--detail-accent': accent }}>
                    <header>
                        <h3 id="jg82-correction-heading">{name} 的未訂正作業</h3>
                        <button type="button" aria-label="關閉作業明細" onClick={onClose}>×</button>
                    </header>
                    <div className="jg82-detail-tools">
                        <strong>未訂正 {detailedMissingItems.length} 項</strong>
                        <label>排序 <select value={sortBy} onChange={event => setSortBy(event.target.value)}>
                            <option value="date">日期</option>
                            <option value="name">作業名稱</option>
                        </select></label>
                        {teacher && <button type="button" onClick={handleToggleSelectAll}>
                            {selectedItemIds.length === detailedMissingItems.length ? '取消全選' : '全選'}
                        </button>}
                    </div>
                    <ul className="jg82-detail-list">
                        {detailedMissingItems.map(item => (
                            <li key={item.assignmentId}>
                                {teacher && <label>
                                    <input type="checkbox" aria-label={`選取 ${item.date} ${item.assignmentName}`}
                                           checked={selectedItemIds.includes(item.assignmentId)}
                                           onChange={() => handleToggleSelect(item.assignmentId)} />
                                </label>}
                                <button type="button" onClick={() => onJump(item)}>
                                    <time dateTime={item.date}>{item.date}</time>
                                    <span>{item.assignmentName}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <footer>
                        {teacher && <button type="button" onClick={handleBatchDeleteSelectedItems}
                            disabled={!selectedItemIds.length} title={batchButtonTitle}>
                            ⚠️ 批次標記 {selectedItemIds.length} 項為「已補交 (遲繳)」
                        </button>}
                        <button type="button" onClick={onClose}>關閉</button>
                    </footer>
                </section>
            </div>
        );
    }
    return ( 
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[10000] p-2"> 
            <div className="bg-white rounded-xl shadow-2xl p-6 w-full transform transition-all duration-300 scale-100 max-h-[95vh] flex flex-col"> 
                <div className="relative border-b pb-2 mb-3"> 
                    <h3 className="text-5xl font-bold text-gray-800 text-center">{name} 的未訂正作業</h3> 
                    <button onClick={onClose} className="absolute -top-2 -right-2 text-gray-500 hover:text-gray-800 text-4xl p-2 rounded-full"> <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg> </button> 
                </div> 
                <div className={`p-4 rounded-xl mb-4 shadow-md border-l-8 ${colorClasses.bg} ${colorClasses.border} text-center`}> <div className={`text-4xl font-semibold ${colorClasses.text}`}>累積總計：<span className={`ml-2 font-black ${colorClasses.countText} text-5xl`}>{missingCount}</span> 次</div> </div> 
                <div className="flex justify-between items-center mb-2 border-b pb-2"> <h4 className="text-3xl font-bold text-gray-800">詳細未訂正項目 ({detailedMissingItems.length} 筆紀錄):</h4> {!isJg83 ? <div className="flex flex-wrap items-center justify-end gap-3">
                    <label className="flex items-center gap-2 text-2xl font-medium text-gray-700">排序 <select value={sortBy} onChange={event => setSortBy(event.target.value)} className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-2xl text-gray-800">
                        <option value="date">日期</option>
                        <option value="name">作業名稱</option>
                    </select></label>
                    {authMode === 'ADMIN' && <button onClick={handleToggleSelectAll} className="text-2xl font-medium text-blue-600 hover:text-blue-800 transition">{selectedItemIds.length === detailedMissingItems.length ? '取消全選' : '全選'}</button>}
                </div> : authMode === 'ADMIN' && <button onClick={handleToggleSelectAll} className="text-2xl font-medium text-blue-600 hover:text-blue-800 transition">{selectedItemIds.length === detailedMissingItems.length ? '取消全選' : '全選'}</button>} </div>
                <div className="flex-1 overflow-y-auto"> 
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-4"> 
                        {columns.map((columnItems, colIndex) => ( <ul key={colIndex} className={`divide-y divide-gray-200 rounded-lg ${colIndex % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}> {columnItems.map((item) => { const isSelected = selectedItemIds.includes(item.assignmentId); return ( <li key={item.assignmentId} className={`p-3 flex items-center gap-3 text-3xl text-gray-700 cursor-pointer transition duration-100 ${isSelected ? 'bg-blue-200' : 'hover:bg-blue-50'}`}>
                            {authMode === 'ADMIN' && <input type="checkbox" aria-label={`選取 ${item.date} ${item.assignmentName}`} checked={isSelected} onChange={() => handleToggleSelect(item.assignmentId)} className="h-7 w-7 shrink-0 text-blue-600 rounded cursor-pointer" />}
                            <button type="button" onClick={() => onJump(item)} className="flex flex-1 min-w-0 gap-3 items-center text-left hover:underline">
                            <span className="font-medium text-gray-900 w-32">{item.date}</span> <span className="flex-1">{item.assignmentName}</span> </button></li> ); })} </ul> ))} 
                    </div> 
                </div> 
                {authMode === 'ADMIN' && <div className="mt-4 pt-4 border-t border-green-300"> 
                    <button onClick={handleBatchDeleteSelectedItems} disabled={selectedItemIds.length === 0} className={`w-full py-3 rounded-lg transition duration-150 ease-in-out font-medium text-3xl flex items-center justify-center shadow-lg ${selectedItemIds.length === 0 ? 'bg-gray-400 cursor-not-allowed text-gray-200' : 'bg-green-600 hover:bg-green-700 text-white'}`} title={batchButtonTitle}> <span className="text-5xl mr-2">⚠️</span> 批次標記 {selectedItemIds.length} 項為「已補交 (遲繳)」 </button> 
                </div> }
                <button onClick={onClose} className="mt-4 w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition duration-150 ease-in-out font-medium text-3xl">關閉</button> 
            </div> 
        </div> 
    ); 
};

const AssignmentHeader = ({ assignment, isGlobalLoading, handleDeleteAssignment, handleEditSave, handleMoveAssignment, setEditingAssignmentId, setEditingAssignmentName, editingAssignmentId, editingAssignmentName, authMode }) => { const canReorder = isJg83 || authMode === 'ADMIN'; const isEditing = editingAssignmentId === assignment.id; const [{ isDragging }, drag] = useDrag({ type: ItemTypes.ASSIGNMENT, canDrag: canReorder, item: { id: assignment.id, type: ItemTypes.ASSIGNMENT }, collect: (monitor) => ({ isDragging: monitor.isDragging() }) }); const [, drop] = useDrop({ accept: ItemTypes.ASSIGNMENT, hover: (draggedItem) => { if (draggedItem.id !== assignment.id) { handleMoveAssignment(draggedItem.id, assignment.id); draggedItem.id = assignment.id; } } }); const handleEditStart = useCallback(() => { if (isGlobalLoading) return; if (authMode !== 'ADMIN') { alert("只有老師可以修改作業名稱。"); return; } setEditingAssignmentId(assignment.id); setEditingAssignmentName(assignment.assignmentName); }, [assignment.id, assignment.assignmentName, setEditingAssignmentId, setEditingAssignmentName, isGlobalLoading, authMode]); const handleLocalEditSave = useCallback(() => { if (!isEditing || !editingAssignmentName.trim() || isGlobalLoading) return; handleEditSave(assignment.id, editingAssignmentName).finally(() => { setEditingAssignmentId(null); setEditingAssignmentName(''); }); }, [assignment.id, editingAssignmentName, handleEditSave, isEditing, setEditingAssignmentId, setEditingAssignmentName, isGlobalLoading]); const handleDeleteClick = useCallback((e) => { handleDeleteAssignment(assignment.id, assignment.assignmentName, e.ctrlKey || e.metaKey); }, [assignment.id, assignment.assignmentName, handleDeleteAssignment]); return ( <th ref={canReorder ? (node) => { drag(drop(node)); } : undefined} style={{ opacity: isDragging ? 0.4 : 1, cursor: !canReorder || isGlobalLoading ? 'default' : 'grab' }} className={`px-2 py-4 text-3xl text-center font-semibold uppercase tracking-wider text-gray-800 transition duration-100 ease-in-out sticky top-0 z-50 bg-gray-100 break-words`}> <div className="flex flex-col items-center justify-center group relative min-w-[150px]"> <div className={`relative p-2 rounded-xl shadow-md transition duration-100 border-2 border-transparent ${isEditing ? 'ring-4 ring-blue-400 bg-white' : 'hover:bg-gray-50 bg-white'}`} onDoubleClick={handleEditStart}> {isEditing ? ( <input type="text" value={editingAssignmentName} onChange={(e) => setEditingAssignmentName(e.target.value)} onBlur={handleLocalEditSave} onKeyDown={(e) => { if (e.key === 'Enter') { e.target.blur(); } else if (e.key === 'Escape') { setEditingAssignmentId(null); setEditingAssignmentName(''); } }} className="font-bold text-center text-3xl w-full focus:outline-none bg-transparent" autoFocus disabled={isGlobalLoading} /> ) : <span className={`font-bold ${!canReorder || isGlobalLoading ? 'cursor-default' : 'cursor-pointer'} break-words`}>{assignment.assignmentName}</span>} {!isEditing && authMode === 'ADMIN' && ( <button onClick={handleDeleteClick} disabled={isGlobalLoading} className="absolute -top-3 -right-3 text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 transition duration-150 p-1 rounded-full bg-white shadow-lg"> <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg> </button> )} </div> </div> </th> ); };

const DateTab = ({ date, isSelected, onClick, onEdit, authMode, settlementStatus }) => { const formattedDate = new Date(date).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' }); const handleDoubleClick = (e) => { if (authMode === 'ADMIN' && isSelected && onEdit) { e.stopPropagation(); onEdit(); } }; return ( <div className="relative group"> <button onClick={() => onClick(date)} onDoubleClick={handleDoubleClick} data-jg82-settlement={settlementStatus} aria-label={!isJg83 ? `${date} 日期標籤${settlementStatus ? '，' + settlementStatusLabel[settlementStatus] : ''}` : undefined} className={`px-5 py-3 text-4xl font-semibold rounded-lg transition duration-150 ease-in-out shadow-md whitespace-nowrap flex items-center gap-2 ${isSelected ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`} title={authMode === 'ADMIN' && isSelected ? "雙擊以修改日期" : ""}> {formattedDate} {isSelected && authMode === 'ADMIN' && ( <span onClick={(e) => { e.stopPropagation(); onEdit(); }} className="inline-flex items-center justify-center p-1 bg-white/20 rounded-full hover:bg-white/40 cursor-pointer transition-colors" title="點擊修改日期"> <Pencil className="w-4 h-4 text-white" /> </span> )} </button> </div> ); };

const ProtectedButton = ({ onClick, disabled, className, title, children }) => { return ( <button onClick={onClick} disabled={disabled} className={`${className} transition duration-150`} title={title}>{children}</button> ); };

const useStudents = (db, isOffline, isAuthReady) => {
   const [students, setStudents] = useState(DEFAULT_STUDENTS);
   const [loadingStudents, setLoadingStudents] = useState(true);
   const [rosterDisplayReady, setRosterDisplayReady] = useState(false);
   const getStudentCollectionPath = () => `/artifacts/${appId}/public/data/students`;
   useEffect(() => {
       if (isOffline) { setStudents(DEFAULT_STUDENTS); setLoadingStudents(false); return; }
       if (!db || !isAuthReady) return;
       setLoadingStudents(true);
       setRosterDisplayReady(false);
       const q = query(collection(db, getStudentCollectionPath()));
       const unsubscribe = onSnapshot(q, { includeMetadataChanges: !isJg83 }, (snapshot) => {
           if (!isJg83) setRosterDisplayReady(!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites);
           const loadedStudents = [];
           snapshot.forEach((doc) => { loadedStudents.push({ ...doc.data(), id: doc.id }); });
           if (loadedStudents.length > 0) {
               loadedStudents.sort((a, b) => parseInt(a.id) - parseInt(b.id));
               setStudents(loadedStudents);
           } else { setStudents(DEFAULT_STUDENTS); }
           setLoadingStudents(false);
       }, (error) => { console.error("讀取學生名單失敗:", error); setStudents(DEFAULT_STUDENTS); setLoadingStudents(false); setRosterDisplayReady(false); });
       return () => unsubscribe();
   }, [db, isOffline, isAuthReady]);
   return { students, loadingStudents, rosterDisplayReady };
};

const useCategories = (db, userId, isAuthReady, setAlertMessage, isOffline, students) => { 
   const [categories, setCategories] = useState([]); 
   const [loadingCategories, setLoadingCategories] = useState(true); 
   const getInitialSubmissionStatus = useMemo(() => students.reduce((status, student) => { status[student.id] = true; return status; }, {}), [students]); 
   const initializeCategories = useCallback(async (db, userId) => { if (!db || !userId) return; setLoadingCategories(true); const path = getCategoryCollectionPath(); const categoriesCollection = collection(db, path); try { const snapshot = await getDocs(categoriesCollection); if (snapshot.empty) { const batchPromises = INITIAL_CATEGORIES.map(cat => { const newDocRef = doc(categoriesCollection); return setDoc(newDocRef, { ...cat, createdAt: Timestamp.now() }); }); await Promise.all(batchPromises); } } catch (e) { console.error("Error initializing categories:", e); } setLoadingCategories(false); }, []); 
   useEffect(() => { if (isOffline) { setCategories(INITIAL_CATEGORIES.map((cat, i) => ({ ...cat, id: `offline-cat-${i}` }))); setLoadingCategories(false); return; } if (isAuthReady && db && userId) { if (isJg83) initializeCategories(db, userId);
     const path = getCategoryCollectionPath();
     let checkedInitialCategories = false;
     const unsubscribe = onSnapshot(collection(db, path), {includeMetadataChanges: !isJg83}, (snapshot) => {
       if (!isJg83) {
         if (snapshot.metadata.fromCache) return;
         if (!checkedInitialCategories) {
           checkedInitialCategories = true;
           if (snapshot.empty) { void initializeCategories(db, userId); return; }
         }
       }
       const loadedCategories = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })); loadedCategories.sort((a, b) => (a.order || 0) - (b.order || 0)); setCategories(loadedCategories); setLoadingCategories(false); }, (e) => { console.error("Error fetching categories:", e); if (e.code !== 'permission-denied') { setAlertMessage("讀取作業項目清單時發生錯誤。"); } setLoadingCategories(false); }); return () => unsubscribe(); } }, [isAuthReady, db, userId, setAlertMessage, initializeCategories, isOffline]);
   const addCategory = useCallback(async (name) => { const trimmedName = name.trim(); if (!trimmedName) return false; if (categories.some(c => c.name === trimmedName)) { setAlertMessage(`科目模板「${trimmedName}」已經存在。`); return false; } if (isOffline) { const newOrder = categories.length > 0 ? categories[categories.length - 1].order + 1 : 0; setCategories(prev => [...prev, { id: `offline-cat-${Date.now()}`, name: trimmedName, order: newOrder }]); return true; } if (!db || !userId) return false; const newDocRef = doc(collection(db, getCategoryCollectionPath())); const newOrder = categories.length > 0 ? categories[categories.length - 1].order + 1 : 0; try { await setDoc(newDocRef, { name: trimmedName, order: newOrder, createdAt: Timestamp.now() }); return true; } catch (e) { console.error("Error adding category:", e); setAlertMessage("新增科目模板失敗。"); return false; } }, [db, userId, categories, setAlertMessage, isOffline]); const deleteCategory = useCallback(async (categoryId, categoryName) => { if (!window.confirm(`確定要刪除科目模板「${categoryName}」嗎？此操作只會將該科目從「自動新增」清單中移除。`)) return; if (isOffline) { setCategories(prev => prev.filter(c => c.id !== categoryId)); setAlertMessage(`科目模板「${categoryName}」已刪除 (離線)。`); return; } if (!db || !userId) return; try { await deleteDoc(doc(db, getCategoryCollectionPath(), categoryId)); setAlertMessage(`科目模板「${categoryName}」已刪除。`); } catch (e) { console.error("Error deleting category:", e); setAlertMessage("刪除科目模板失敗。"); } }, [db, userId, setAlertMessage, isOffline]); const editCategory = useCallback(async (categoryId, currentName, newName) => { const trimmedName = newName.trim(); if (!trimmedName || trimmedName === currentName) return; if (categories.some(c => c.name === trimmedName && c.id !== categoryId)) { setAlertMessage(`科目模板「${trimmedName}」已經存在。`); return; } if (isOffline) { setCategories(prev => prev.map(c => c.id === categoryId ? { ...c, name: trimmedName } : c)); return; } if (!db || !userId) return; try { await setDoc(doc(db, getCategoryCollectionPath(), categoryId), { name: trimmedName }, { merge: true }); setAlertMessage(`科目模板名稱已從「${currentName}」更新為「${trimmedName}」。`); } catch (e) { console.error("Error editing category:", e); setAlertMessage("編輯科目模板失敗。"); } }, [db, userId, categories, setAlertMessage, isOffline]); const moveCategory = useCallback(async (dragId, hoverId) => { const dragIndex = categories.findIndex(c => c.id === dragId); const hoverIndex = categories.findIndex(c => c.id === hoverId); if (dragIndex === -1 || hoverIndex === -1) return; const dragCategory = categories[dragIndex]; const hoverCategory = categories[hoverIndex]; if (isOffline) { const newCategories = [...categories]; newCategories[dragIndex] = { ...dragCategory, order: hoverCategory.order }; newCategories[hoverIndex] = { ...hoverCategory, order: dragCategory.order }; newCategories.sort((a, b) => a.order - b.order); setCategories(newCategories); return; } if (!db || !userId) return; const batch = writeBatch(db); const path = getCategoryCollectionPath(); batch.set(doc(db, path, dragCategory.id), { order: hoverCategory.order }, { merge: true }); batch.set(doc(db, path, hoverCategory.id), { order: dragCategory.order }, { merge: true }); try { await batch.commit(); } catch (e) { console.error("Error moving category:", e); setAlertMessage("調整項目順序失敗。"); } }, [db, userId, categories, setAlertMessage, isOffline]); return { categories, loadingCategories, addCategory, deleteCategory, editCategory, moveCategory, getInitialSubmissionStatus }; };

// --- [主程式] App ---
const App = () => {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [allAssignmentsByDate, setAllAssignmentsByDate] = useState({});
  const [selectedDisplayDate, setSelectedDisplayDate] = useState(getTodayDate());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [alertMessage, setAlertMessage] = useState(null);
  const [confirmationModal, setConfirmationModal] = useState(null);
  const [editingAssignmentId, setEditingAssignmentId] = useState(null);
  const [editingAssignmentName, setEditingAssignmentName] = useState('');
  const [missingStudent, setMissingStudent] = useState(null);
  const [revealedMissingStats, setRevealedMissingStats] = useState(() => new Set());
  const missingStatsTimers = useRef(new Map());
  useEffect(() => {
    const timers = missingStatsTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);
  const [newAssignmentDate, setNewAssignmentDate] = useState(getTodayDate());
  const [authTimeout, setAuthTimeout] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authMode, setAuthMode] = useState('GUEST');
  const puzzlePreferences = Jg82Puzzle.useDisplaySettings(
    isJg83 ? null : db, !isJg83 && isOffline, isAuthReady, authMode === 'ADMIN', setAlertMessage
  );
  const isPuzzleView = !isJg83 && puzzlePreferences.appearance === 'puzzle';
  const isCandyView = !isJg83 && puzzlePreferences.appearance === 'candy';
  const usesJg82ClassTools = isPuzzleView || isCandyView;
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [showAllMissingModal, setShowAllMissingModal] = useState(false);
  const [focusedStudentId, setFocusedStudentId] = useState(null);
  const [showBankModal, setShowBankModal] = useState(false);
  const [rewardState, setRewardState] = useState(null);
  const [gameAwards,setGameAwards] = useState([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState(() => getInitialAcademicYear(getTodayDate()));
  const [dashboardStudent, setDashboardStudent] = useState(null);
  const [syncData, setSyncData] = useState(null);
  const [assignmentDates, setAssignmentDates] = useState([]);
  const manualAssignmentTags = isJg83 ? selectedAcademicYear === '115' : usesJg82ClassTools;
  const hasDateMarkers = !isJg83 || manualAssignmentTags;
  const [broadcastData, setBroadcastData] = useState(null);
  const [dismissedBroadcastTime, setDismissedBroadcastTime] = useState(null);
  const [showBroadcastEditor, setShowBroadcastEditor] = useState(false);
  const [broadcastInput, setBroadcastInput] = useState("");
  const [puzzleBroadcastDraft, setPuzzleBroadcastDraft] = useState("");
  const [bcBgColor, setBcBgColor] = useState("bg-white");
  const [bcTextColor, setBcTextColor] = useState("text-slate-800");
  const [bcFontSize, setBcFontSize] = useState(80);
  const [bcAlign, setBcAlign] = useState("text-center"); 
  const [bcBiauKai, setBcBiauKai] = useState(false);
  
  const { students, loadingStudents, rosterDisplayReady } = useStudents(db, isOffline, !isJg83 || isAuthReady);
  const { bankData, updateBankBalance, setBankBalancedDirectly, setBankData, toggleClaimedSemester, gameReceipts } = useStudentBank(db, isAuthReady, isOffline, students, selectedAcademicYear);
  const { settlements: dailySettlements, settlementsReady, settlementsError, settlementDisplayReady } = useDailySettlements(db, isAuthReady, isOffline);
  const { categories, loadingCategories, addCategory, deleteCategory, editCategory, moveCategory, getInitialSubmissionStatus } = useCategories(db, userId, isAuthReady, setAlertMessage, isOffline, students);

  const deadline = useDeadline(db, !isJg83 && isAuthReady, isOffline && !isJg83, authMode === 'ADMIN');
  const rule = deadline.rule;
  const deadlineAvailable = !isJg83;
  const waitingForDeadline = deadlineAvailable && !deadline.ready;
  const finishGameReward = useCallback(async (award,outcome) => {
    const input={action:'finishGameReward',studentId:award.studentId,date:award.date,attemptId:award.attemptId,outcome};
    const teacher=authMode==='ADMIN';
    if (isJg83||isOffline||!db || (award.teacher&&!teacher)) throw new Error('請恢復原操作身分與連線後再確認獎勵。');
    const teacherUser=teacher?auth?.currentUser:null;
    if(teacher&&!teacherUser)throw new Error('教師登入狀態已失效。');
    if(jg82BankEnabled&&!teacher&&!await ensureJg82Session(award.studentId))throw new Error('請先確認學生身分。');
    return jg82BankEnabled
      ? requestJg82Correction(input,teacherUser)
      : requestJg82FirestoreCorrection(db,input,teacher?{role:'teacher'}:{role:'student',studentId:award.studentId});
  },[auth,authMode,db,isOffline]);
  const initialFor = useCallback(() => isJg83 ? getInitialSubmissionStatus :
    Object.fromEntries(Object.keys(getInitialSubmissionStatus).map(id=>[id,false])),
    [getInitialSubmissionStatus]);

  useEffect(() => {
    if (!hasDateMarkers || isOffline || !db || !isAuthReady) return;
    return onSnapshot(collection(db, getAssignmentDatesPath()), snapshot => {
      setAssignmentDates(snapshot.docs.map(dateDoc => dateDoc.id));
    }, error => console.error('Error fetching assignment dates:', error));
  }, [hasDateMarkers, isOffline, db, isAuthReady]);

  const syncFromVoyageLog = useCallback(async (targetDate) => {
    if (!db || isOffline) return null;
    try {
      const colName = getAnnouncementsCollection(selectedAcademicYear);

      const snap = await getDocs(collection(db, colName));
      if (snap.empty) return null;

      const allLogs = snap.docs.map(d => {
        const data = d.data();
        const dateStr = data.date || d.id;
        return {
          id: d.id,
          date: String(dateStr).replace(/\//g, "-"),
          rawItems: data.items || []
        };
      });

      allLogs.sort((a, b) => b.date.localeCompare(a.date));

      const formattedTarget = String(targetDate).replace(/\//g, "-");
      let chosenLog = allLogs.find(log => log.date < formattedTarget);

      if (!chosenLog && !manualAssignmentTags) {
        chosenLog = allLogs[0];
      }

      if (!chosenLog) return null;

      const candidates = chosenLog.rawItems
        .map(item => typeof item === 'string' ? item : (item.text || ""))
        .map(t => t.trim())
        .filter(t => t !== "" && !t.startsWith('※') && !t.startsWith(' ') && !t.includes('新航程開始'));

      return candidates.length > 0 ? { date: chosenLog.date, candidates } : null;
    } catch (e) {
      console.error("同步失敗:", e);
      return null;
    }
  }, [db, isOffline, selectedAcademicYear, manualAssignmentTags]);

  const executeCreateAssignments = useCallback(async (date, assignmentNames) => {
    if (waitingForDeadline) return setAlertMessage("請等截止時間設定同步後再新增。");
    setLoading(true);
    const dObj = new Date(date);
    const mStr = String(dObj.getMonth() + 1).padStart(2, '0');
    setSelectedSemester(mStr >= '02' && mStr <= '07' ? 'S2' : 'S1');
    setSelectedMonth(mStr);

    const assignmentsToCreate = assignmentNames.map((name, idx) => ({
      assignmentName: name,
      order: idx,
      assignmentDate: date,
      submissionStatus: initialFor(date),
      makeupClaimed: {}, 
      createdAt: serverTimestamp()
    }));

    if (isOffline) {
      const newItems = assignmentsToCreate.map((a, i) => ({ ...a, id: `offline-${Date.now()}-${i}`, createdAt: new Date().toISOString() }));
      setAllAssignmentsByDate(prev => ({ ...prev, [date]: newItems }));
    } else {
      const batch = writeBatch(db);
      const path = getAssignmentCollectionPath();
      assignmentsToCreate.forEach(data => {
        batch.set(doc(collection(db, path)), data);
      });
      await batch.commit();
    }
    setSelectedDisplayDate(date);
    setLoading(false);
  }, [db, isOffline, initialFor, waitingForDeadline]);

  const createEmptyAssignmentDate = useCallback(async date => {
    if (authMode !== 'ADMIN' && !isOffline) return;
    if (!isOffline && (!db || !userId)) return;

    setLoading(true);
    try {
      if (!isOffline) {
        await setDoc(doc(db, getAssignmentDatesPath(), date), { date }, { merge: true });
      }
      setAssignmentDates(prev => prev.includes(date) ? prev : [...prev, date]);
      const month = date.slice(5, 7);
      setSelectedSemester(month >= '02' && month <= '07' ? 'S2' : 'S1');
      setSelectedMonth(month);
      setSelectedDisplayDate(date);
    } catch (error) {
      console.error('Error creating assignment date:', error);
      setAlertMessage('新增日期失敗，請確認網路連線或權限後再試。');
    } finally {
      setLoading(false);
    }
  }, [authMode, db, isOffline, userId]);

  const handleAcademicYearChange = (event) => {
    const academicYear = event.target.value;
    if (isJg83) {
      const year = ACADEMIC_YEARS[academicYear];
      const today = getTodayDate();
      const firstDay = `${year.startYear}-08-01`;
      const lastDay = `${year.endYear}-07-31`;
      setNewAssignmentDate(today >= firstDay && today <= lastDay ? today : firstDay);
      setSyncData(null);
    }
    setSelectedAcademicYear(academicYear);
  };

  const academicYear = selectedAcademicYear;
  const currentYearConfig = ACADEMIC_YEARS[selectedAcademicYear] || ACADEMIC_YEARS['115'];
  const startYear = currentYearConfig.startYear;
  const endYear = currentYearConfig.endYear;
  const academicStart = `${startYear}-08-01`;
  const academicEnd = `${endYear}-07-31`;

  const semesters = [
    { id: 'S1', name: `上學期 (${startYear}/8 - ${endYear}/1)`, startMonth: '08', endMonth: '01', startYear: startYear, endYear: endYear },
    { id: 'S2', name: `下學期 (${endYear}/2 - ${endYear}/7)`, startMonth: '02', endMonth: '07', startYear: endYear, endYear: endYear }
  ];

  const curM = new Date().getMonth() + 1;
  const initSemester = (curM >= 2 && curM <= 7) ? 'S2' : 'S1';
  const initMonth = String(curM).padStart(2, '0');

  const [selectedSemester, setSelectedSemester] = useState(initSemester);
  const [showExamSettings, setShowExamSettings] = useState(false);
  const [candySettingsSection, setCandySettingsSection] = useState(null);
  const termStart = selectedSemester === 'S1' ? academicStart : `${endYear}-02-01`;
  const termEnd = selectedSemester === 'S1' ? `${endYear}-01-31` : academicEnd;
  const examSettings = useJg82ExamCutoff({
    db, isAuthReady, isOffline, enabled: !isJg83, teacher: authMode === 'ADMIN',
    academicYear: selectedAcademicYear, semester: selectedSemester,
    start: termStart, end: termEnd, fallback: isJg83 ? '' : '2026-11-03',
  });
  const cutOffDate = examSettings.cutoff;
  const [selectedMonth, setSelectedMonth] = useState(initMonth);
  const [unlockClicks, setUnlockClicks] = useState({});
  const confirmationHeading = useRef(null);
  const [jumpTarget, setJumpTarget] = useState(null);
  const stopMissingStatsTimer = (studentId) => {
    const timer = missingStatsTimers.current.get(studentId);
    if (timer === undefined) return;
    clearTimeout(timer);
    missingStatsTimers.current.delete(studentId);
  };

  const hideMissingStats = (studentId) => {
    stopMissingStatsTimer(studentId);
    setRevealedMissingStats(previous => {
      if (!previous.has(studentId)) return previous;
      const next = new Set(previous);
      next.delete(studentId);
      return next;
    });
  };

  const revealMissingStats = (studentId) => {
    stopMissingStatsTimer(studentId);
    setRevealedMissingStats(previous => new Set(previous).add(studentId));
    missingStatsTimers.current.set(studentId, setTimeout(() => hideMissingStats(studentId), 3000));
  };

  const closeMissingDetails = () => {
    if (!isJg83 && authMode === 'GUEST' && missingStudent) {
      hideMissingStats(missingStudent.id);
    }
    setMissingStudent(null);
  };

  const jumpToMissing = ({ date, assignmentId }) => {
    if (!allAssignmentsByDate[date]?.some(a => a.id === assignmentId)) return;
    const month = date.slice(5, 7);
    setSelectedSemester(month >= '02' && month <= '07' ? 'S2' : 'S1');
    setSelectedMonth(month);
    setSelectedDisplayDate(date);
    setFocusedStudentId(null);
    closeMissingDetails();
    setJumpTarget(date);
  };
  useEffect(() => {
    if (!jumpTarget || jumpTarget !== selectedDisplayDate) return;
    const frame = requestAnimationFrame(() => {
      confirmationHeading.current?.scrollIntoView({ block: 'start' });
      setJumpTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jumpTarget, selectedDisplayDate]);
  const [pendingCorrections, setPendingCorrections] = useState({});
  const correctionsInFlight = useRef(new Set());
  const correctionPaints = useRef(new Map());

  useEffect(() => {
      if (!isJg83Preview) return;
      for (const [key, trace] of correctionPaints.current) {
          const assignment = allAssignmentsByDate[trace.date]?.find(item => item.id === trace.assignmentId);
          if (pendingCorrections[key] || !assignment || (assignment.submissionStatus[trace.studentId] ?? true) !== trace.nextStatus) continue;
          correctionPaints.current.delete(key);
          requestAnimationFrame(() => requestAnimationFrame(() => {
              console.debug(`Correction status paint: ${Math.round(performance.now() - trace.started)} ms`);
          }));
      }
  }, [allAssignmentsByDate, pendingCorrections]);

  useEffect(() => {
    const realMonth = new Date().getMonth() + 1;
    const realSemester = (realMonth >= 2 && realMonth <= 7) ? 'S2' : 'S1';
    const defaultMonth = selectedSemester === realSemester
      ? String(realMonth).padStart(2, '0')
      : selectedSemester === 'S1' ? '08' : '02';
    setSelectedMonth(month => {
      const selectedDateMonth = selectedDisplayDate.slice(5, 7);
      const selectedDateSemester = selectedDateMonth >= '02' && selectedDateMonth <= '07' ? 'S2' : 'S1';
      if ((hasDateMarkers || jumpTarget === selectedDisplayDate) && selectedDisplayDate >= academicStart && selectedDisplayDate <= academicEnd
        && selectedDateMonth === month && selectedDateSemester === selectedSemester) return month;
      return defaultMonth;
    });
  }, [selectedAcademicYear, selectedSemester]);

  const months = useMemo(() => [ { id: '08', name: `8月`, color: 'bg-green-500', semester: 'S1' }, { id: '09', name: `9月`, color: 'bg-teal-500', semester: 'S1' }, { id: '10', name: `10月`, color: 'bg-cyan-500', semester: 'S1' }, { id: '11', name: `11月`, color: 'bg-blue-500', semester: 'S1' }, { id: '12', name: `12月`, color: 'bg-indigo-500', semester: 'S1' }, { id: '01', name: `1月`, color: 'bg-purple-500', semester: 'S1' }, { id: '02', name: `2月`, color: 'bg-pink-500', semester: 'S2' }, { id: '03', name: `3月`, color: 'bg-rose-500', semester: 'S2' }, { id: '04', name: `4月`, color: 'bg-red-500', semester: 'S2' }, { id: '05', name: `5月`, color: 'bg-orange-500', semester: 'S2' }, { id: '06', name: `6月`, color: 'bg-amber-500', semester: 'S2' }, { id: '07', name: `7月`, color: 'bg-yellow-500', semester: 'S2' }, ], []);

  useEffect(() => { 
    const timer = setTimeout(() => { if (loading) setAuthTimeout(true); }, 8000); 
    if (!firebaseConfig) { 
      console.error("Firebase configuration is missing."); 
      setError("無法載入 Firebase 設定。請檢查環境配置。"); 
      setLoading(false); 
      return; 
    } 
    try { 
      const app = initializeApp(firebaseConfig); 
      const firestore = initializeFirestore(app, { experimentalForceLongPolling: true }); 
      const firebaseAuth = getAuth(app);
      if (isJg82Emulator) {
        connectFirestoreEmulator(firestore, '127.0.0.1', 8089);
        connectAuthEmulator(firebaseAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
      }
      setDb(firestore); 
      setAuth(firebaseAuth); 
      const unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => { 
        if (user) { 
          setUserId(user.uid); 
          setIsAuthReady(true); 
          setIsAuthenticated(true); 
          setAuthMode(isTeacher(user) ? 'ADMIN' : 'GUEST');
        } else { 
          try { 
            await signInAnonymously(firebaseAuth); 
          } catch(err) { 
            console.error("Auto guest login error:", err); 
            setUserId('guest_user'); 
            setIsAuthReady(true); 
            setIsAuthenticated(true); 
            setAuthMode('GUEST'); 
          } 
        } 
        setLoadingLogin(false); 
      }); 
      return () => { unsubscribe(); clearTimeout(timer); }; 
    } catch (e) { 
      console.error("Firebase initialization failed:", e); 
      setError("初始化失敗：" + e.message); 
      setLoading(false); 
    } 
  }, []);

  const handleGoOffline = () => { setIsOffline(true); setUserId('guest_user'); setIsAuthReady(true); setLoading(false); setIsAuthenticated(true); setAuthMode('GUEST'); };
  const handleAdminLogin = async (email, password) => {
    setLoadingLogin(true);
    setLoginError('');
    try {
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      if (!isTeacher(user)) {
        await signOut(auth);
        setLoginError('此帳號未獲授權管理本班。');
        return;
      }
      setIsOffline(false);
      setShowLoginScreen(false);
    } catch (error) {
      console.error("Login failed", error);
      if (error.code === 'auth/invalid-email') {
        setLoginError('Email 格式不正確');
      } else if (['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential'].includes(error.code)) {
        setLoginError('帳號或密碼錯誤');
      } else if (error.code === 'auth/too-many-requests') {
        setLoginError('嘗試次數過多，請稍後再試。');
      } else {
        setLoginError('登入失敗：' + error.message);
      }
    } finally {
      setLoadingLogin(false);
    }
  };
  const handleGuestLogin = async () => { setLoadingLogin(true); setLoginError(''); try { if (!auth.currentUser) await signInAnonymously(auth); setShowLoginScreen(false); setIsAuthenticated(true); setLoadingLogin(false); } catch (error) { console.error("Anonymous login failed", error); setLoginError('訪客登入失敗，請稍後再試。'); setLoadingLogin(false); } };
  const handleLogout = async () => { try { if (!isJg83 && jg82BankEnabled) await clearJg82Session().catch(() => {}); await signOut(auth); setAuthMode('GUEST'); setLoginError(''); setLoadingLogin(false); setShowLoginScreen(true); } catch (e) { console.error("Logout failed", e); } };

  useEffect(() => {
    if (!db) return;
    const unsubscribeBroadcast = onSnapshot(doc(db, "broadcasts", "current"), (snap) => {
      if (snap.exists()) {
        setBroadcastData(snap.data());
      } else {
        setBroadcastData(null);
      }
    });
    return () => unsubscribeBroadcast();
  }, [db]);

  // JG82 history and live board reuse the same semester snapshot. Category loading
  // must not stop/restart this large listener; the global loading gate checks it separately.
  const assignmentCategoryDependency = isJg83 ? loadingCategories : false;
  const [assignmentDisplayScope, setAssignmentDisplayScope] = useState(null);
  const currentAssignmentDisplayScope = selectedAcademicYear + "-" + selectedSemester;
  useEffect(() => { 
    if (isOffline) { setLoading(false); return; } 
    if (!isAuthReady || !db || !userId) return; 
    setAssignmentDisplayScope(null);
    const path = getAssignmentCollectionPath(); 
    const assignmentsCollection = collection(db, path); 
    const currentSemData = semesters.find(s => s.id === selectedSemester); 
    let q; 
    if (currentSemData) { 
      const startDate = `${currentSemData.startYear}-${currentSemData.startMonth}-01`; 
      const endDate = `${currentSemData.endYear}-${currentSemData.endMonth}-31`; 
      q = query( assignmentsCollection, where("assignmentDate", ">=", startDate), where("assignmentDate", "<=", endDate) ); 
    } else { 
      q = query(assignmentsCollection); 
    } 
    const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
      if (isJg83 && snapshot.metadata.fromCache) return;
      if (!isJg83) setAssignmentDisplayScope(snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? null : selectedAcademicYear + "-" + selectedSemester);
      const groupedData = {}; 
      snapshot.docs.forEach(doc => { 
        const data = doc.data(); 
        const date = data.assignmentDate; 
        if (date) { 
          if (!groupedData[date]) { groupedData[date] = []; } 
          groupedData[date].push({ 
            id: doc.id, 
            assignmentName: data.assignmentName, 
            order: data.order ?? 999, 
            submissionStatus: data.submissionStatus || {}, 
            completedAt: data.completedAt || {}, 
            makeupClaimed: data.makeupClaimed || {}, 
            deadlineMissed: data.deadlineMissed || {},
            historicalTargetEvidence: data.historicalTargetEvidence || {},
            teacherTodayCycleFirst: data.teacherTodayCycleFirst || {},
            lateCompletedDate: data.lateCompletedDate || {},
            createdAt: data.createdAt?.toDate().toISOString() 
          }); 
        } 
      }); 
      setAllAssignmentsByDate(groupedData); 
      if (!assignmentCategoryDependency) { setLoading(false); } 
    }, (e) => { 
      setAssignmentDisplayScope(null);
      console.error("Error fetching assignments:", e); 
      if (e.code === 'permission-denied') { 
        console.warn("Permission denied (transient)"); 
      } else { 
        setAlertMessage("讀取資料時發生錯誤，請稍後再試。"); 
        setAuthTimeout(true); 
      } 
      setLoading(false); 
    }); 
    return () => unsubscribe(); 
  }, [isAuthReady, db, userId, assignmentCategoryDependency, isOffline, selectedSemester, selectedAcademicYear]);

  const assignmentsForSelectedDate = useMemo(() => { const assignments = allAssignmentsByDate[selectedDisplayDate] || []; return assignments.sort((a, b) => a.order - b.order); }, [allAssignmentsByDate, selectedDisplayDate]);
  const assignmentMap = useMemo(() => { return assignmentsForSelectedDate.reduce((acc, assignment) => { acc[assignment.assignmentName] = { id: assignment.id, submissionStatus: assignment.submissionStatus, makeupClaimed: assignment.makeupClaimed, lateCompletedDate: assignment.lateCompletedDate, deadlineMissed: assignment.deadlineMissed, completedAt: assignment.completedAt, historicalTargetEvidence: assignment.historicalTargetEvidence, teacherTodayCycleFirst: assignment.teacherTodayCycleFirst }; return acc; }, {}); }, [assignmentsForSelectedDate]);
  const filteredMonths = useMemo(() => { const currentSemesterData = semesters.find(s => s.id === selectedSemester); if (!currentSemesterData) return months; return months.filter(m => m.semester === selectedSemester); }, [months, selectedSemester, semesters]);
  useEffect(() => { if (filteredMonths.length > 0) { const currentMonthExists = filteredMonths.some(m => m.id === selectedMonth); if (!currentMonthExists) { setSelectedMonth(filteredMonths[0].id); } } }, [selectedSemester, filteredMonths, selectedMonth]);
  
  const availableDates = useMemo(() => {
    const dates = Object.keys(allAssignmentsByDate);
    const markers = !hasDateMarkers ? [] : isJg83
      ? assignmentDates
      : assignmentDates.filter(date => date >= academicStart && date <= academicEnd);
    return [...new Set(dates.concat(markers))].sort();
  }, [allAssignmentsByDate, assignmentDates, hasDateMarkers, academicStart, academicEnd]);
  const displayedDates = useMemo(() => availableDates.filter(date =>
    date.slice(5, 7) === selectedMonth
    && (!(isJg83 || usesJg82ClassTools) || Number(date.slice(0, 4)) === (selectedMonth >= '08' ? startYear : endYear))
  ), [availableDates, selectedMonth, startYear, endYear, usesJg82ClassTools]);

  const candyCompletedDates = useMemo(() => {
    if (!isCandyView || authMode !== 'ADMIN' || !students.length) return new Set();
    return new Set(displayedDates.filter(date => {
      const assignments = allAssignmentsByDate[date];
      return assignments?.length && assignments.every(assignment => students.every(({ id }) => {
        const status = assignment.submissionStatus?.[id];
        return status === true || status === 'late';
      }));
    }));
  }, [isCandyView, authMode, students, displayedDates, allAssignmentsByDate]);
  
  useEffect(() => {
    const currentSelectedMonth = selectedDisplayDate.substring(5, 7);
    const displayYear = Number(selectedDisplayDate.slice(0, 4));
    const expectedYear = selectedMonth >= '08' ? startYear : endYear;
    const hasAvailableDate = displayedDates.includes(selectedDisplayDate);
    if (currentSelectedMonth !== selectedMonth || ((isJg83 || usesJg82ClassTools) && displayYear !== expectedYear)
      || (isJg83 && displayedDates.length > 0 && !hasAvailableDate)) {
      if (displayedDates.length > 0) {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        if (displayedDates.includes(todayStr)) {
          setSelectedDisplayDate(todayStr);
        } else {
          const pastOrToday = displayedDates.filter(d => d <= todayStr);
          if (pastOrToday.length > 0) {
            setSelectedDisplayDate(pastOrToday[pastOrToday.length - 1]);
          } else {
            setSelectedDisplayDate(displayedDates[0]);
          }
        }
      } else {
        const currentSem = semesters.find(s => s.id === selectedSemester);
        const year = (selectedMonth >= '08') ? currentSem?.startYear : currentSem?.endYear;
        if (year) setSelectedDisplayDate(`${year}-${selectedMonth.padStart(2, '0')}-01`);
      }
    }
  }, [displayedDates, selectedMonth, semesters, selectedSemester, selectedDisplayDate, startYear, endYear, usesJg82ClassTools]);

  const studentMissingStats = useMemo(() => {
    const stats = students.map(student => ({ 
      id: student.id, 
      name: student.name, 
      currentMissingCount: 0, 
      legacyMissingCount: 0,  
      missingCount: 0,        
      missingDetails: [] 
    }));

    Object.keys(allAssignmentsByDate).forEach(date => {
      const assignmentsOnDate = allAssignmentsByDate[date] || [];
      assignmentsOnDate.forEach(assignment => {
        const submissionStatus = assignment.submissionStatus || {};
        students.forEach((student, index) => {
          if (submissionStatus[student.id] === false) {
            if (date > cutOffDate) {
              stats[index].currentMissingCount += 1;
            } else {
              stats[index].legacyMissingCount += 1;
            }
            stats[index].missingCount += 1;
            stats[index].missingDetails.push({ date: date, assignment: assignment.assignmentName });
          }
        });
      });
    });
    return stats.sort((a, b) => b.currentMissingCount - a.currentMissingCount);
  }, [allAssignmentsByDate, students, cutOffDate]);

  const monthlyStudentStats = useMemo(() => { const stats = {}; students.forEach(student => { stats[student.id] = { studentName: student.name, monthStats: {} }; months.forEach(month => { stats[student.id].monthStats[month.id] = { daysCompleted: 0, daysLate: 0, daysMissing: 0, totalDays: 0 }; }); }); Object.keys(allAssignmentsByDate).forEach(date => { const monthId = date.substring(5, 7); const assignmentsOnDate = allAssignmentsByDate[date] || []; if (assignmentsOnDate.length === 0) return; students.forEach(student => { if (stats[student.id].monthStats[monthId]) { let worstStatusOfDay = 'true'; for (const assignment of assignmentsOnDate) { const status = assignment.submissionStatus[student.id]; if (status === false) { worstStatusOfDay = 'false'; break; } if (status === 'late') { worstStatusOfDay = 'late'; } } stats[student.id].monthStats[monthId].totalDays++; if (worstStatusOfDay === 'false') { stats[student.id].monthStats[monthId].daysMissing++; } else if (worstStatusOfDay === 'late') { stats[student.id].monthStats[monthId].daysLate++; } else { stats[student.id].monthStats[monthId].daysCompleted++; } } }); }); return stats; }, [allAssignmentsByDate, months, students]);
  
  const handleNewAssignmentDateChange = (e) => { setNewAssignmentDate(e.target.value); };
  
  const handleVoyageImport = async () => {
    const result = await syncFromVoyageLog(selectedDisplayDate);
    if (result) {
      setShowExamSettings(false);
      setCandySettingsSection(null);
      setSyncData({ targetDate: selectedDisplayDate, ...result });
    } else {
      setAlertMessage('找不到前一天的日誌紀錄。');
    }
  };

  const handleAddNewDate = useCallback(async (date = newAssignmentDate) => {
    if (!date || (manualAssignmentTags && authMode !== 'ADMIN' && !isOffline)) return;
    if ((isJg83 || usesJg82ClassTools) && (date < academicStart || date > academicEnd)) {
      setAlertMessage('請選擇目前學年度內的日期。');
      return;
    }
    if (availableDates.includes(date)) {
      alert("該日期已存在，請直接在標籤中選擇。"); 
      return; 
    }
    
    setLoading(true);
    const syncResult = await syncFromVoyageLog(date);
    setLoading(false);

    if (syncResult) {
      setSyncData({ targetDate: date, creatingDate: true, ...syncResult });
    } else if (manualAssignmentTags) {
      await createEmptyAssignmentDate(date);
    } else {
      await executeCreateAssignments(date, categories.map(c => c.name));
      setAlertMessage(`找不到前日日誌，已自動套用預設科目模板。`);
    }
  }, [newAssignmentDate, availableDates, syncFromVoyageLog, categories, executeCreateAssignments, academicStart, academicEnd, manualAssignmentTags, authMode, isOffline, createEmptyAssignmentDate, usesJg82ClassTools]);

  const handleAddNewAssignment = useCallback(async (category = null) => {
      if (waitingForDeadline) return setAlertMessage("請等截止時間設定同步後再新增。");
      if (!isJg83 && authMode !== 'ADMIN') return;
      if (!selectedDisplayDate) { alert("請先選擇或新增一個日期。"); return; }
      
      if (category && authMode !== 'ADMIN' && !isOffline) return;
      const name = category?.name ?? '新增作業';
      const currentAssignments = assignmentsForSelectedDate || [];
      if (category && currentAssignments.some(item => item.assignmentName === name)) return;
      const maxOrder = currentAssignments.reduce((max, item) => Math.max(max, item.order || 0), -1);
      const newOrder = maxOrder + 1;

      if (isOffline) { 
          const newId = `offline-assign-${Date.now()}`; 
          const newAssign = { id: newId, assignmentName: name, assignmentDate: selectedDisplayDate, order: newOrder, submissionStatus: initialFor(selectedDisplayDate), makeupClaimed: {}, createdAt: new Date().toISOString() };
          setAllAssignmentsByDate(prev => { 
              const current = prev[selectedDisplayDate] || []; 
              return { ...prev, [selectedDisplayDate]: [...current, newAssign] }; 
          }); 
          return; 
      }
      
      if (!db || !userId) return; 
      setLoading(true);
      try { 
          const collectionRef = collection(db, getAssignmentCollectionPath()); 
          const data = {
              assignmentName: name,
              assignmentDate: selectedDisplayDate,
              order: newOrder,
              submissionStatus: initialFor(selectedDisplayDate),
              makeupClaimed: {},
              createdAt: serverTimestamp(),
          };
          if (category) {
              const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name));
              const labelKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
              const dateRef = doc(db, getAssignmentDatesPath(), selectedDisplayDate);
              const assignmentRef = doc(collectionRef);
              await runTransaction(db, async transaction => {
                  const dateMarker = await transaction.get(dateRef);
                  const existingId = dateMarker.get('tagAssignments')?.[labelKey];
                  if (existingId) {
                      const existing = await transaction.get(doc(collectionRef, existingId));
                      if (existing.get('assignmentDate') === selectedDisplayDate && existing.get('assignmentName') === name) return;
                  }
                  transaction.set(assignmentRef, data);
                  transaction.set(dateRef, {
                      date: selectedDisplayDate,
                      tagAssignments: { [labelKey]: assignmentRef.id },
                  }, { merge: true });
              });
          } else {
              await setDoc(doc(collectionRef), data);
          }
      } catch (e) { 
          console.error("Error adding assignment:", e); 
          setAlertMessage("新增作業失敗。"); 
      } finally { 
          setLoading(false); 
      }
  }, [selectedDisplayDate, isOffline, assignmentsForSelectedDate, initialFor, waitingForDeadline, db, userId, authMode]);

  const handleDeleteAssignment = useCallback(async (id, name, force) => {
      if (authMode !== 'ADMIN' && !isOffline) return; if (!force && !window.confirm(`確定要刪除作業「${name}」嗎？`)) return;
      if (isOffline) { setAllAssignmentsByDate(prev => ({ ...prev, [selectedDisplayDate]: prev[selectedDisplayDate].filter(a => a.id !== id) })); return; }
      try { await deleteDoc(doc(db, getAssignmentCollectionPath(), id)); } catch (e) { console.error("Delete failed:", e); }
  }, [authMode, isOffline, db, selectedDisplayDate]);

  const handleEditAssignmentName = useCallback(async (id, newName) => {
      if (isOffline) { setAllAssignmentsByDate(prev => ({ ...prev, [selectedDisplayDate]: prev[selectedDisplayDate].map(a => a.id === id ? { ...a, assignmentName: newName } : a) })); return; }
      const docRef = doc(db, getAssignmentCollectionPath(), id); await setDoc(docRef, { assignmentName: newName }, { merge: true });
  }, [isOffline, db, selectedDisplayDate]);

  const handleMoveAssignment = useCallback(async (dragId, hoverId) => {
      if (!isJg83 && authMode !== 'ADMIN') return;
      const items = [...assignmentsForSelectedDate]; 
      const dragIndex = items.findIndex(i => i.id === dragId); 
      const hoverIndex = items.findIndex(i => i.id === hoverId); 
      if (dragIndex === -1 || hoverIndex === -1) return;
      
      const dragItem = items[dragIndex]; 
      
      const newItems = [...items]; 
      newItems.splice(dragIndex, 1); 
      newItems.splice(hoverIndex, 0, dragItem); 
      
      const updatedItems = newItems.filter(i => i).map((item, index) => ({ ...item, order: index })); 
      
      setAllAssignmentsByDate(prev => ({ 
          ...prev, 
          [selectedDisplayDate]: updatedItems 
      })); 
      
      if (isOffline) return;
      
      const batch = writeBatch(db); 
      const path = getAssignmentCollectionPath(); 
      updatedItems.forEach(item => {
           const docRef = doc(db, path, item.id);
           batch.update(docRef, { order: item.order });
      });
      batch.commit().catch(e => console.error("Reorder failed:", e));
      
  }, [assignmentsForSelectedDate, isOffline, db, selectedDisplayDate, authMode]);

  const isDaySettled = useMemo(() => dailySettlements[selectedDisplayDate]?.isSettled || false, [dailySettlements, selectedDisplayDate]);
  const pendingSettlementCount = !isJg83
    ? pendingHomeworkCount(dailySettlements[selectedDisplayDate], assignmentsForSelectedDate, students)
    : 0;
  const dateSettlementStatuses = useMemo(() => {
    if (isJg83 || isOffline) return {};
    const teacher = authMode === 'ADMIN';
    const homeworkReady = rosterDisplayReady && !loadingStudents
      && assignmentDisplayScope === currentAssignmentDisplayScope;
    return Object.fromEntries(displayedDates.map(date => [date, settlementDisplayStatus({
      settlement: dailySettlements[date], assignments: allAssignmentsByDate[date], students,
      teacher, settlementsReady: isAuthReady && settlementDisplayReady, homeworkReady,
    })]));
  }, [isOffline, isAuthReady, authMode, rosterDisplayReady, loadingStudents, assignmentDisplayScope,
      currentAssignmentDisplayScope, displayedDates, dailySettlements, allAssignmentsByDate, students, settlementDisplayReady]);
  
  const handleBatchSettlement = useCallback(async () => {
    if (!selectedDisplayDate) return;
    const settledData = dailySettlements[selectedDisplayDate];
    const assignments = assignmentsForSelectedDate;
    if (assignments.length === 0) return;

    const todayStr = getTodayDate();
    const isPastDate = selectedDisplayDate < todayStr;
    let shouldIssueReward = true; 

    const rewardLabel = isJg83 ? "銀幣" : "獎勵";
    if (isPastDate) {
        if (!window.confirm(`⚠️ 偵測到這是過去的日期 (${selectedDisplayDate})！\n\n請問您要【補發${rewardLabel}】給全對的學生嗎？\n\n● 按【確定】= 補發${rewardLabel} + 鎖定日期\n● 按【取消】= 不發${rewardLabel} + 僅鎖定日期 (用於封存舊資料)`)) {
            shouldIssueReward = false;
        }
    }

    const greenStudentIds = [];
    students.forEach(s => {
        const isEligible = !isJg83 ? dailyHomeworkReward(assignments,s.id) : assignments.every(a => {
            const status = a.submissionStatus?.[s.id];
            if (status === true) return true;
            if (status === 'late') {
                const lateDate = a.lateCompletedDate?.[s.id];
                return lateDate === selectedDisplayDate;
            }
            return false;
        });
        if (isEligible) greenStudentIds.push(s.id);
    });

    const claimedMap = settledData?.silverRewardClaimed || {};
    const newWinners = greenStudentIds.filter(id => !claimedMap[id]);

    if (newWinners.length === 0 && (isJg83 || isOffline || isDaySettled)) {
        alert("所有符合資格的學生都已經處理過了！(無新增獲獎者)");
        if (!isDaySettled) {
             const settlementRef = doc(db, getDailySettlementPath(), selectedDisplayDate);
             setDoc(settlementRef, { isSettled: true, settledAt: serverTimestamp() }, { merge: true });
        }
        return;
    }

    const expectedRewards = isJg83 ? {} : Object.fromEntries(newWinners.map(id => [id,dailyHomeworkReward(assignments,id)]));
    const describeReward = ({silver,bronze}) => `${silver} 銀幣${bronze ? `＋${bronze} 銅幣` : ''}`;
    const newWinnerNames = newWinners.map(id => {
        const s = students.find(stud => stud.id === id);
        const name = s ? `${s.id}.${s.name[0]}O${s.name.slice(2)}` : id;
        return expectedRewards[id] ? `${name}　${describeReward(expectedRewards[id])}` : name;
    });
    
    if (shouldIssueReward && newWinners.length) {
        if (!window.confirm(`【確認發放】\n\n將發放${rewardLabel}給以下 ${newWinners.length} 位學生：\n${newWinnerNames.join('、')}`)) return;
    } else if (!shouldIssueReward && newWinners.length) {
        alert(`【封存模式】\n\n將標記此日期為「已結算」，但 **不會** 發放${rewardLabel}給這 ${newWinners.length} 位學生。`);
    }

    setLoading(true);

    try {
        if (!isJg83 && !isOffline) {
            if (!auth?.currentUser) throw new Error('教師登入狀態已失效。');
            const input = {action:'settle', date:selectedDisplayDate, issueRewards:shouldIssueReward,
                expectedWinners:newWinners, expectedRewards};
            const {awardedStudentIds} = jg82BankEnabled
                ? await requestJg82Correction(input,auth.currentUser)
                : await requestJg82FirestoreCorrection(db,input,{role:'teacher'});
            if (awardedStudentIds.length) {
                setAlertMessage(`✅ 結算完成！\n\n${newWinnerNames.join('\n')}`);
            } else {
                setAlertMessage(shouldIssueReward ? '結算完成，沒有新增獲獎者。' : '🔒 封存完成！日期已鎖定，未發放任何獎勵。');
            }
            return;
        }
        const batch = writeBatch(db);
        const settlementRef = doc(db, getDailySettlementPath(), selectedDisplayDate);
        const newClaims = {};
        newWinners.forEach(id => newClaims[id] = true);

        batch.set(settlementRef, { 
            isSettled: true, 
            silverRewardClaimed: newClaims,
            ...(!isJg83 && (shouldIssueReward ? {homeworkRewards:expectedRewards} : {silverRewardUnissued:newClaims})),
            settledAt: serverTimestamp() 
        }, { merge: true });

        await batch.commit();
        
        if (shouldIssueReward) {
            if (isJg83) newWinners.forEach(sid => { updateBankBalance(sid,0,2,0); });
            else await Promise.all(newWinners.map(sid => {
                const {silver,bronze} = expectedRewards[sid];
                return updateBankBalance(sid,0,silver,bronze);
            }));
            setAlertMessage(isJg83 ? `✅ 結算完成！\n\n恭喜以下 ${newWinners.length} 位同學獲得 +2 銀幣：\n${newWinnerNames.join('、')}`
                : `✅ 結算完成！\n\n${newWinnerNames.join('\n')}`);
        } else {
            setAlertMessage(`🔒 封存完成！\n日期已鎖定，未發放任何獎勵。`);
        }
        
    } catch (e) {
        console.error("Settlement failed:", e);
        setAlertMessage(!isJg83 && e.message ? e.message : "結算操作失敗。");
    } finally {
        setLoading(false);
    }
  }, [auth, selectedDisplayDate, dailySettlements, assignmentsForSelectedDate, students, db, isOffline, updateBankBalance, isDaySettled]);

  // 🌟【關鍵修復】防止銅幣重複發放、防止狀態儲存失敗回滾
  const handleToggleSubmission = useCallback(async (assignment, studentId, currentStatus) => {
      const assignmentData = !isOffline ? assignment : (assignmentMap[assignment.assignmentName] ?? Object.values(assignmentMap).find(a=>a.id===assignment.id));
      if (!assignmentData) return; 
      
      const settledData = dailySettlements[selectedDisplayDate];
      const isSettled = settledData?.isSettled || false;
      const isStrictMode = isSettled === true;
      const teacherCyclePast = !isJg83 && authMode==='ADMIN' && selectedDisplayDate < homeworkDate(new Date());
      const teacherCycleToday = !isJg83 && authMode==='ADMIN' && selectedDisplayDate === homeworkDate(new Date());
      if ((teacherCyclePast || teacherCycleToday) && isOffline) {
          const cell=teacherCycleToday?
              todayTeacherCell(rule,selectedDisplayDate,studentId,assignmentData,new Date(),assignmentData.id):
              historicalTeacherCell(rule,selectedDisplayDate,studentId,assignmentData,assignmentData.id);
          setAllAssignmentsByDate(prev=>({...prev,[selectedDisplayDate]:(prev[selectedDisplayDate]||[]).map(a=>
              a.id!==assignmentData.id?a:{...a,submissionStatus:{...a.submissionStatus,[studentId]:cell.status},
                deadlineMissed:{...a.deadlineMissed,[studentId]:cell.missed},
                ...(teacherCycleToday?{teacherTodayCycleFirst:{...a.teacherTodayCycleFirst,[studentId]:cell.first}}:
                  {historicalTargetEvidence:{...a.historicalTargetEvidence,[studentId]:cell.evidence}})})}));
          return;
      }

      if (isJg83 && !isOffline) {
          const cellKey = `${studentId}-${assignmentData.id}`;
          if (!settlementsReady || correctionsInFlight.current.has(cellKey)) return;
          const status = currentStatus ?? true;
          if (!isStrictMode && status === 'late' && (unlockClicks[cellKey] || 0) < 2) {
              setUnlockClicks(prev => ({ ...prev, [cellKey]: (prev[cellKey] || 0) + 1 }));
              return;
          }
          const directWrite = !isStrictMode && auth?.currentUser?.isAnonymous;
          const nextStatus = status === true ? false : status === false ? 'late' : !isStrictMode;
          const started = performance.now();
          correctionsInFlight.current.add(cellKey);
          setPendingCorrections(prev => ({
              ...prev,
              [cellKey]: { nextStatus: directWrite ? nextStatus : undefined },
          }));
          if (isJg83Preview) {
              correctionPaints.current.set(cellKey, {
                  date: selectedDisplayDate, assignmentId: assignmentData.id, studentId, nextStatus, started,
              });
              requestAnimationFrame(() => requestAnimationFrame(() => {
                  console.debug(`Correction feedback paint: ${Math.round(performance.now() - started)} ms`);
              }));
          }
          try {
              if (directWrite) {
                  await updateDoc(
                      doc(db, getAssignmentCollectionPath(), assignmentData.id),
                      new FieldPath('submissionStatus', studentId), nextStatus,
                      'lastGuestCorrectionStudentId', studentId,
                  );
                  setAllAssignmentsByDate(prev => {
                      const assignments = prev[selectedDisplayDate];
                      const current = assignments?.find(item => item.id === assignmentData.id);
                      if (!current || (current.submissionStatus[studentId] ?? true) !== status) return prev;
                      return {
                          ...prev,
                          [selectedDisplayDate]: assignments.map(item => item === current
                              ? { ...item, submissionStatus: { ...item.submissionStatus, [studentId]: nextStatus } }
                              : item),
                      };
                  });
                  if (isJg83Preview) {
                      console.debug(`Correction Firestore acknowledgment: ${Math.round(performance.now() - started)} ms`);
                  }
                  setUnlockClicks(prev => {
                      const next = { ...prev };
                      delete next[cellKey];
                      return next;
                  });
                  return;
              }
              const token = await auth?.currentUser?.getIdToken();
              const tokenReady = performance.now();
              if (!token) {
                  correctionPaints.current.delete(cellKey);
                  setAlertMessage('登入狀態已失效，請重新整理後再試。');
                  return;
              }
              const response = await fetch('/api/correction-status', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({
                      assignmentId: assignmentData.id, studentId, date: selectedDisplayDate,
                      expectedStatus: status, expectedSettled: isStrictMode
                  }),
              });
              if (isJg83Preview) {
                  console.debug('Correction request ' + JSON.stringify({
                      tokenMs: Math.round(tokenReady - started),
                      requestMs: Math.round(performance.now() - tokenReady),
                      serverTiming: response.headers.get('Server-Timing'),
                      status: response.status,
                  }));
              }
              if (response.status === 409) {
                  const { conflicts = [] } = await response.json();
                  const fields = conflicts.map(field => ({
                      submissionStatus: '這一格的訂正狀態',
                      isSettled: '當日結算狀態',
                  })[field]).filter(Boolean);
                  correctionPaints.current.delete(cellKey);
                  setAlertMessage(`${fields.join('、') || '訂正狀態'}已有變更，請確認同步後的畫面再點選。`);
                  return;
              }
              if (!response.ok) throw new Error('Correction update failed');
              const { reward } = await response.json();
              setUnlockClicks(prev => {
                  const next = { ...prev };
                  delete next[cellKey];
                  return next;
              });
              if (reward) setRewardState({ type: reward });
          } catch (error) {
              correctionPaints.current.delete(cellKey);
              setAlertMessage(directWrite && error.code === 'permission-denied'
                  ? '這一格或當日結算狀態已有變更，請確認同步後的畫面再點選。'
                  : '無法儲存訂正狀態，請稍後再試。');
          } finally {
              correctionsInFlight.current.delete(cellKey);
              setPendingCorrections(prev => {
                  const next = { ...prev };
                  delete next[cellKey];
                  return next;
              });
          }
          return;
      }

      if (!isJg83 && !isOffline) {
          const cellKey = `${studentId}-${assignmentData.id}`;
          if (!settlementsReady || correctionsInFlight.current.has(cellKey)) return;
          correctionsInFlight.current.add(cellKey);
          setPendingCorrections(prev => ({...prev, [cellKey]:{}}));
          try {
              const teacher = authMode === 'ADMIN';
              const teacherUser = teacher ? auth?.currentUser : null;
              if (teacher && !teacherUser) throw new Error('教師登入狀態已失效。');
              if (jg82BankEnabled && !teacher && !await ensureJg82Session(studentId)) return;
              const input = teacherCyclePast || teacherCycleToday
                  ? {action:teacherCyclePast?'teacherCyclePast':'teacherCycleToday',assignmentId:assignmentData.id,studentId,date:selectedDisplayDate,
                      expectedStatus:currentStatus??true,expectedSettled:isStrictMode,
                      expectedDeadlineMissed:assignmentData.deadlineMissed?.[studentId]===true}
                  : {action:'toggle', assignmentId:assignmentData.id, studentId, date:selectedDisplayDate,
                      expectedStatus:currentStatus ?? true, expectedSettled:isStrictMode};
              // No new listener or periodic query. The transaction checks the actual
              // day's complete rows only on a candidate individual green transition.
              // Keep even concurrent last-cell clicks eligible; the wallet's daily
              // receipt is checked atomically and makes the challenge one-time.
              // Send a hint even if a local settings snapshot is stale. The already-read
              // authoritative settings document decides whether any extra reads are needed.
              const wantsGame = selectedDisplayDate===homeworkDate(new Date())
                  && !gameReceipts.current[studentId]?.[selectedDisplayDate]
                  && (currentStatus===false || teacherCycleToday && assignmentData.deadlineMissed?.[studentId]===true);
              if(wantsGame && globalThis.crypto?.randomUUID) input.gameAttemptId=globalThis.crypto.randomUUID();
              const actor=teacher?{role:'teacher'}:{role:'student',studentId};
              let result;
              try {
                  result=jg82BankEnabled
                      ? await requestJg82Correction(input,teacherUser)
                      : await requestJg82FirestoreCorrection(db,input,actor);
              } catch(error) {
                  // A guest with failed anonymous sign-in may lack wallet write permission.
                  // The failed transaction made no writes; do not let a game
                  // permission problem prevent the original homework mark.
                  if(jg82BankEnabled||!input.gameAttemptId||error.code!=='permission-denied')throw error;
                  delete input.gameAttemptId;
                  result=await requestJg82FirestoreCorrection(db,input,actor);
                  setAlertMessage('作業已登記，但目前無法開啟遊戲獎勵；請教師確認設定。');
              }
              const {reward,gameReward}=result;
              if(input.gameAttemptId && gameReward?.attemptId===input.gameAttemptId &&
                  (gameReward.state==='reserved'||(gameReward.kind==='animation'&&gameReward.state==='settled'))){
                  const award={...gameReward,studentId,date:selectedDisplayDate,teacher,label:`${studentId} 號`};
                  gameReceipts.current={...gameReceipts.current,[studentId]:{...gameReceipts.current[studentId],[selectedDisplayDate]:gameReward}};
                  setGameAwards(previous=>previous.some(item=>item.attemptId===award.attemptId)?previous:[...previous,award]);
              }
              if (reward) setRewardState({type: reward});
          } catch (error) {
              setAlertMessage(error.message);
          } finally {
              correctionsInFlight.current.delete(cellKey);
              setPendingCorrections(prev => {
                  const next = {...prev};
                  delete next[cellKey];
                  return next;
              });
          }
          return;
      }

      if (!isJg83 && !isStrictMode) {
          const completed = currentStatus === false ? completion(rule, selectedDisplayDate, studentId, new Date(), assignmentData.id) : false;
          if (currentStatus === false && completed === false) {
              setAlertMessage('作業日期還沒到，當天起可登記完成。');
              return;
          }
          const status = completed === 'overTarget' ? true : completed;
          const marked = completed === 'overTarget';
          if (isOffline) {
              setAllAssignmentsByDate(prev => ({
                  ...prev,
                  [selectedDisplayDate]: prev[selectedDisplayDate].map(a => a.id !== assignmentData.id ? a : {
                      ...a, submissionStatus:{...a.submissionStatus,[studentId]:status},
                      deadlineMissed:{...a.deadlineMissed,[studentId]:marked},
                  }),
              }));
          } else {
              await updateDoc(doc(db,getAssignmentCollectionPath(),assignmentData.id),
                  new FieldPath('submissionStatus',studentId),status,
                  new FieldPath('deadlineMissed',studentId),marked);
          }
          return;
      }
      if (!isJg83 && currentStatus === false && selectedDisplayDate >= homeworkDate(new Date())) {
          if (selectedDisplayDate > homeworkDate(new Date())) {
              setAlertMessage('作業日期還沒到，當天起可登記完成。');
              return;
          }
          const marked = completion(rule,selectedDisplayDate,studentId,new Date(),assignmentData.id) === 'overTarget';
          if (isOffline) {
              setAllAssignmentsByDate(prev => ({
                  ...prev,
                  [selectedDisplayDate]: prev[selectedDisplayDate].map(a => a.id !== assignmentData.id ? a : {
                      ...a, submissionStatus:{...a.submissionStatus,[studentId]:true},
                      deadlineMissed:{...a.deadlineMissed,[studentId]:marked},
                  }),
              }));
          } else {
              await updateDoc(doc(db,getAssignmentCollectionPath(),assignmentData.id),
                  new FieldPath('submissionStatus',studentId),true,
                  new FieldPath('deadlineMissed',studentId),marked);
          }
          return;
      }

      // --- 非嚴格模式（未結算的一般日常登記）---
      if (!isStrictMode) {
          const newStatus = currentStatus === false ? 'late' : !(currentStatus === true || currentStatus === undefined);
          
          if (isOffline) {
              setAllAssignmentsByDate(prev => { 
                  const newMap = { ...prev }; 
                  newMap[selectedDisplayDate] = (newMap[selectedDisplayDate] || []).map(a => 
                      a.id === assignmentData.id ? { ...a, submissionStatus: { ...a.submissionStatus, [studentId]: newStatus } } : a
                  ); return newMap; 
              });
          } else {
              const docRef = doc(db, getAssignmentCollectionPath(), assignmentData.id);
              await setDoc(docRef, { submissionStatus: { [studentId]: newStatus } }, { merge: true });
          }
          return;
      }

      // --- 嚴格模式（已結算發布後的補交模式）---
      let newStatus;
      let bronzeChange = 0;
      let silverChange = 0;
      let goldChange = 0; 
      let makeupUpdate = {}; 
      let settlementUpdate = null; 
      let triggerAnimation = null;
      let markGoldSemester = null;

      const isAlreadyClaimed = assignmentData.makeupClaimed?.[studentId] === true;

      if (currentStatus === true || currentStatus === undefined) {
          newStatus = false;
          if (settledData?.silverRewardClaimed?.[studentId]) {
              const paid = isJg83 ? {silver:2,bronze:0} : paidHomeworkReward(settledData,studentId);
              silverChange = -paid.silver;
              bronzeChange = -paid.bronze;
              settlementUpdate = { [`silverRewardClaimed.${studentId}`]: deleteField(),
                  ...(!isJg83 && { [`homeworkRewards.${studentId}`]: deleteField(), [`silverRewardUnissued.${studentId}`]: deleteField() }) };
              if (!isJg83 && assignmentData.deadlineMissed?.[studentId]) {
                  makeupUpdate[`deadlineMissed.${studentId}`] = deleteField();
              }
          }
      } else if (currentStatus === false) {
          newStatus = 'late';
          const todayDateStr = new Date().toISOString().split('T')[0];
          
          // 🛡️ 防重複核心 1：若該作業「尚未領過補交獎勵」，才加 10 銅幣並標記已領
          if (!isAlreadyClaimed) {
              bronzeChange = 10;
              makeupUpdate = { 
                  [`makeupClaimed.${studentId}`]: true,
                  [`lateCompletedDate.${studentId}`]: todayDateStr
              };
              triggerAnimation = 'BRONZE';
          } else {
              // 已經領過者，純粹切換狀態，不額外加幣
              makeupUpdate = {
                  [`lateCompletedDate.${studentId}`]: todayDateStr
              };
          }
          
          // 檢查學生是否全部作業都清空了
          const allStudentAssignments = Object.values(allAssignmentsByDate).flat();
          const redAssignments = allStudentAssignments.filter(a => 
              a.submissionStatus[studentId] === false && a.id !== assignmentData.id 
          );
          
          if (redAssignments.length === 0) {
              const studentBank = bankData[studentId] || {};
              const claimedInCurrentSemester = studentBank.claimedSemesters?.[selectedSemester] === true;

              if (!claimedInCurrentSemester) {
                  // 本學期首度全數清空：發放 3 金幣 + 慶祝動畫
                  triggerAnimation = 'GOLD_CLEAR';
                  goldChange = 3;
                  markGoldSemester = selectedSemester;
              } else {
                  if (!isAlreadyClaimed) triggerAnimation = 'BRONZE';
              }
          }

      } else {
          // 由 late 切回 false
          newStatus = false;
          // 若之前曾領過銅幣，扣回 10 銅幣並移除領取標記
          if (isAlreadyClaimed) {
              bronzeChange = -10; 
              makeupUpdate = { [`makeupClaimed.${studentId}`]: deleteField() };
          }
          const cellKey = `${studentId}-${assignmentData.id}`; 
          setUnlockClicks(prev => { const next = {...prev}; delete next[cellKey]; return next; }); 
      }

      // 🛡️ 獎勵發放與資料庫寫入一體化（絕不提前 return）
      if (bronzeChange !== 0 || silverChange !== 0 || goldChange !== 0 || markGoldSemester) {
          await updateBankBalance(studentId, goldChange, silverChange, bronzeChange, markGoldSemester);
      }
      
      if (triggerAnimation) { 
          setRewardState({ type: triggerAnimation }); 
      }

      if (isOffline) {
          setAllAssignmentsByDate(prev => {
              const newMap = { ...prev };
              const todayDateStr = new Date().toISOString().split('T')[0];
              newMap[selectedDisplayDate] = (newMap[selectedDisplayDate] || []).map(a => {
                  if (a.id !== assignmentData.id) return a;
                  const updatedLateDates = { ...(a.lateCompletedDate || {}) };
                  const updatedClaimed = { ...(a.makeupClaimed || {}) };
                  if (newStatus === 'late') {
                      updatedLateDates[studentId] = todayDateStr;
                      if (!isAlreadyClaimed) updatedClaimed[studentId] = true;
                  } else {
                      delete updatedClaimed[studentId];
                  }
                  return {
                      ...a,
                      submissionStatus: { ...a.submissionStatus, [studentId]: newStatus },
                      makeupClaimed: updatedClaimed,
                      lateCompletedDate: updatedLateDates
                  };
              });
              return newMap;
          });
      } else {
          try {
              const batch = writeBatch(db);
              const assignRef = doc(db, getAssignmentCollectionPath(), assignmentData.id);
              if (newStatus !== undefined) {
                  batch.update(assignRef, { [`submissionStatus.${studentId}`]: newStatus, ...makeupUpdate });
                  if (settlementUpdate) {
                      const settleRef = doc(db, getDailySettlementPath(), selectedDisplayDate);
                      batch.update(settleRef, settlementUpdate);
                  }
                  await batch.commit();
              }
          } catch(err) {
              console.error("狀態更新失敗:", err);
              alert("更新狀態至資料庫失敗，請確認網路連線。");
          }
      }
  }, [auth, authMode, db, assignmentMap, rule, unlockClicks, isOffline, allAssignmentsByDate, updateBankBalance, selectedDisplayDate, dailySettlements, settlementsReady, bankData, selectedSemester]);

  // 批次登記僅限未發布日期，保留既有結算與錢幣流程。
  const handleSetAllSubmissions = useCallback(async (newStatus) => {
      if ((authMode !== 'ADMIN' && (!isJg83 || !isOffline)) || loading || loadingCategories || loadingStudents) return;
      if (!selectedDisplayDate || !assignmentsForSelectedDate.length || !students.length) return;
      if (dailySettlements[selectedDisplayDate]?.isSettled) return;
      if (!isOffline && (!db || !userId)) return;
      if (waitingForDeadline) return setAlertMessage('請等截止時間同步後再操作。');
      if (!isJg83 && newStatus && selectedDisplayDate !== homeworkDate(new Date())) {
          setAlertMessage('全勾僅適用於當天。過去日期請逐項登記補交。');
          return;
      }
      const targets = students;
      const submissionStatus = Object.fromEntries(targets.map(student => [student.id, newStatus]));
      setLoading(true);
      try {
          if (!isJg83) {
              if (isOffline) {
                  const now=new Date();
                  setAllAssignmentsByDate(prev=>({...prev,[selectedDisplayDate]:(prev[selectedDisplayDate]||[]).map(a=>{
                    const submissionStatus={...a.submissionStatus},deadlineMissed={...a.deadlineMissed};
                    for (const student of targets) {
                      const cell=bulkCell(rule,selectedDisplayDate,student.id,now,a,newStatus);
                      if (cell) {submissionStatus[student.id]=cell.status;deadlineMissed[student.id]=cell.missed;}
                    }
                    return {...a,submissionStatus,deadlineMissed};
                  })}));
              } else {
                  if (!settlementsReady || !auth?.currentUser) throw new Error('請確認教師登入及資料同步。');
                  const input={action:'setAll',date:selectedDisplayDate,target:newStatus,
                    assignmentIds:assignmentsForSelectedDate.map(a=>a.id),studentIds:targets.map(s=>String(s.id))};
                  if (jg82BankEnabled) await requestJg82Correction(input,auth.currentUser);
                  else await requestJg82FirestoreCorrection(db,input,{role:'teacher'});
              }
          } else if (isOffline) {
              setAllAssignmentsByDate(prev => ({
                  ...prev,
                  [selectedDisplayDate]: (prev[selectedDisplayDate] || []).map(assignment => ({
                      ...assignment,
                      submissionStatus: { ...assignment.submissionStatus, ...submissionStatus }
                  }))
              }));
          } else {
              if (assignmentsForSelectedDate.length > 500) {
                  setAlertMessage('此日期作業超過批次上限，請改用個別登記。');
                  return;
              }
              const batch = writeBatch(db);
              assignmentsForSelectedDate.forEach(assignment => {
                  const updates = {};
                  targets.forEach(student => { updates[`submissionStatus.${student.id}`] = newStatus; });
                  batch.update(doc(db, getAssignmentCollectionPath(), assignment.id), updates);
              });
              await batch.commit();
          }
          setUnlockClicks(prev => {
              const next = { ...prev };
              assignmentsForSelectedDate.forEach(assignment => {
                  targets.forEach(student => { delete next[`${student.id}-${assignment.id}`]; });
              });
              return next;
          });
      } catch (error) {
          console.error('批次更新狀態失敗:', error);
          setAlertMessage(error.message || '批次更新失敗，請確認網路連線或權限後再試。');
      } finally {
          setLoading(false);
      }
  }, [authMode, isOffline, loading, loadingCategories, loadingStudents, selectedDisplayDate, assignmentsForSelectedDate, students, dailySettlements, db, userId, rule, waitingForDeadline, auth, settlementsReady]);

  const handleEditCurrentDate = useCallback(async (targetOldDate) => {
    const oldDate = typeof targetOldDate === 'string' ? targetOldDate : selectedDisplayDate;
    if (authMode !== 'ADMIN' || !oldDate) return;
    const newDate = prompt(`請輸入新的日期以取代 ${oldDate} (格式: YYYY-MM-DD)`, oldDate);
    if (!newDate || newDate === oldDate) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      alert('日期格式不正確，請使用 YYYY-MM-DD 格式。');
      return;
    }
    const hasDateMarker = hasDateMarkers && assignmentDates.includes(oldDate);
    if ((manualAssignmentTags || hasDateMarker) && (newDate < academicStart || newDate > academicEnd)) {
      setAlertMessage('請選擇目前學年度內的日期。');
      return;
    }
    if (availableDates.includes(newDate)) {
      alert(`日期 ${newDate} 已經存在，請使用其他日期。`);
      return;
    }
    const assignments = allAssignmentsByDate[oldDate] || [];
    if (assignments.length === 0 && !hasDateMarker) {
      setAlertMessage('該日期沒有作業資料可供移動。');
      return;
    }
    if (!isOffline && (!db || !userId)) return;

    setLoading(true);
    try {
      if (isOffline) {
        setAllAssignmentsByDate(prev => {
          const next = { ...prev, [newDate]: assignments.map(a => ({ ...a, assignmentDate: newDate })) };
          delete next[oldDate];
          return next;
        });
      } else {
        const batch = writeBatch(db);
        assignments.forEach(assignment => {
          batch.update(doc(db, getAssignmentCollectionPath(), assignment.id), { assignmentDate: newDate });
        });
        if (hasDateMarker) {
          batch.set(doc(db, getAssignmentDatesPath(), newDate), { date: newDate });
          batch.delete(doc(db, getAssignmentDatesPath(), oldDate));
        }
        await batch.commit();
      }
      if (hasDateMarker) {
        setAssignmentDates(prev => [...new Set([...prev.filter(date => date !== oldDate), newDate])]);
        const month = newDate.slice(5, 7);
        setSelectedSemester(month >= '02' && month <= '07' ? 'S2' : 'S1');
        setSelectedMonth(month);
      }
      setSelectedDisplayDate(newDate);
      setAlertMessage(`日期已成功從 ${oldDate} 修改為 ${newDate}`);
    } catch (error) {
      console.error('Error modifying date:', error);
      setAlertMessage('修改日期失敗，請檢查網路或權限。');
    } finally {
      setLoading(false);
    }
  }, [authMode, selectedDisplayDate, allAssignmentsByDate, isOffline, db, userId,
    manualAssignmentTags, hasDateMarkers, assignmentDates, availableDates, academicStart, academicEnd]);

  const handleBatchDelete = useCallback(async (assignmentIds, dateMarkers, successMessage, failureMessage) => {
    if (authMode !== 'ADMIN' && !isOffline) {
      setAlertMessage('權限不足：只有老師可以執行批次刪除。');
      return false;
    }
    if (assignmentIds.length === 0 && dateMarkers.length === 0) return false;
    if (!isOffline && (!db || !userId)) return false;
    setLoading(true);
    try {
      if (isOffline) {
        setAllAssignmentsByDate(prev => {
          const next = {};
          for (const [date, assignments] of Object.entries(prev)) {
            const remaining = assignments.filter(assignment => !assignmentIds.includes(assignment.id));
            const removedEntireDate = usesJg82ClassTools && remaining.length !== assignments.length && !remaining.length;
            if (remaining.length > 0 || (!removedEntireDate && !dateMarkers.includes(date))) next[date] = remaining;
          }
          return next;
        });
      } else {
        const batch = writeBatch(db);
        assignmentIds.forEach(id => batch.delete(doc(db, getAssignmentCollectionPath(), id)));
        dateMarkers.forEach(date => batch.delete(doc(db, getAssignmentDatesPath(), date)));
        await batch.commit();
      }
      if (dateMarkers.length > 0) {
        setAssignmentDates(prev => prev.filter(date => !dateMarkers.includes(date)));
      }
      setAlertMessage(successMessage + (isOffline ? ' (離線)' : ''));
      return true;
    } catch (error) {
      console.error('Delete failed:', error);
      setAlertMessage(failureMessage);
      return false;
    } finally {
      setLoading(false);
    }
  }, [db, userId, isOffline, authMode, usesJg82ClassTools]);

  const handleDeleteStudentGlobalData = useCallback(async (studentId, studentName) => { if (authMode !== 'ADMIN' && !isOffline) { setAlertMessage("權限不足。"); return; } if (isOffline) { setAllAssignmentsByDate(prev => { const newMap = { ...prev }; Object.keys(newMap).forEach(date => { newMap[date] = newMap[date].map(a => { const newStatus = { ...a.submissionStatus }; delete newStatus[studentId]; return { ...a, submissionStatus: newStatus }; }); }); return newMap; }); setAlertMessage(`[離線] 成功刪除 ${studentName} 的所有訂正紀錄。`); return; } if (!db || !userId) return; if (!window.confirm(`【極度危險】確定要永久刪除學生 ${studentName} (${studentId}) 在所有日期上的所有訂正紀錄嗎？此操作不可逆轉！`)) { return; } setLoading(true); try { const path = getAssignmentCollectionPath(); const assignmentCollection = collection(db, path); const snapshot = await getDocs(assignmentCollection); const batch = writeBatch(db); let updateCount = 0; snapshot.docs.forEach(doc => { const docRef = doc.ref; const data = doc.data(); const submissionStatus = data.submissionStatus || {}; if (submissionStatus.hasOwnProperty(studentId)) { const newSubmissionStatus = { ...submissionStatus }; delete newSubmissionStatus[studentId]; batch.set(docRef, { submissionStatus: newSubmissionStatus }, { merge: true }); updateCount++; } }); await batch.commit(); setAlertMessage(`成功刪除 ${studentName} 的所有訂正紀錄 (${updateCount} 筆作業文件受到影響)。`); } catch (e) { console.error("Error deleting student data:", e); setAlertMessage("刪除學生數據失敗，請檢查權限或連線。"); } finally { setLoading(false); } }, [db, userId, setAlertMessage, isOffline, authMode]);
  const showConfirmation = useCallback((type, dates, label) => {
    if (authMode !== 'ADMIN' && !isOffline) {
      setAlertMessage('權限不足。');
      return;
    }
    if (isCandyView) dates = dates.filter(date => !dailySettlements[date]?.isSettled);
    const assignmentIds = dates.flatMap(date => (allAssignmentsByDate[date] || []).map(item => item.id).filter(Boolean));
    const dateMarkers = hasDateMarkers ? dates.filter(date => assignmentDates.includes(date)) : [];
    if (assignmentIds.length === 0 && dateMarkers.length === 0) {
      alert(`${label}沒有作業紀錄可以刪除。`);
      return;
    }
    const [icon, confirmTitle, confirmColor] = {
      DAILY: ['🧨', '日期', 'bg-gray-900'],
      MONTHLY: ['💣', '月份', 'bg-amber-800'],
      SEMESTER: ['☢️', '學期', 'bg-rose-500'],
    }[type];
    const markerMessage = dateMarkers.length ? `和 ${dateMarkers.length} 個日期標籤` : '';
    setConfirmationModal({
      title: `${icon} 確定刪除 ${label} 的作業紀錄嗎？`,
      message: `此操作將永久移除 ${assignmentIds.length} 筆作業紀錄${markerMessage}。刪除後不可恢復。`,
      confirmTitle,
      confirmColor,
      action: type,
      data: { assignmentIds, dateMarkers, label },
    });
  }, [authMode, isOffline, allAssignmentsByDate, assignmentDates, hasDateMarkers, isCandyView, dailySettlements]);

  const handleDeleteDateAssignments = () => showConfirmation('DAILY', [selectedDisplayDate], selectedDisplayDate);

  const handleDeleteMonthAssignments = () => {
    const monthName = months.find(month => month.id === selectedMonth)?.name || '該月';
    const dates = availableDates.filter(date => date.slice(5, 7) === selectedMonth);
    showConfirmation('MONTHLY', dates, monthName);
  };

  const handleDeleteSemesterAssignments = () => {
    const semester = semesters.find(item => item.id === selectedSemester);
    if (!semester) return;
    const start = `${semester.startYear}-${semester.startMonth}-01`;
    const end = `${semester.endYear}-${semester.endMonth}-31`;
    showConfirmation('SEMESTER', availableDates.filter(date => date >= start && date <= end), semester.name);
  };

  const executeDelete = useCallback(async () => {
    if (!confirmationModal) return;
    const { action, data: { assignmentIds, dateMarkers, label } } = confirmationModal;
    setConfirmationModal(null);
    const success = await handleBatchDelete(assignmentIds, dateMarkers, `已刪除 ${label} 的作業紀錄。`, '刪除失敗。');
    if (!success) return;
    const remainingDates = availableDates.filter(date => date !== selectedDisplayDate);
    setSelectedDisplayDate(action === 'DAILY' && remainingDates.length ? remainingDates.at(-1) : getTodayDate());
  }, [confirmationModal, availableDates, selectedDisplayDate, handleBatchDelete]);

  const handleExportData = useCallback(async () => { 
      if (!isOffline && (!db || !userId)) { setAlertMessage("請等待應用程式載入並登入後再匯出。"); return; } 
      setLoading(true); 
      try { 
          const exportObj = {
              version: 'v23.1',
              timestamp: new Date().toISOString(),
              students: students,
              assignments: [],
              bankData: bankData,
              allAssignmentsByDate: isOffline ? allAssignmentsByDate : undefined
          };
          if (isOffline) { 
              Object.values(allAssignmentsByDate).forEach(assignments => { exportObj.assignments.push(...assignments); });
          } else { 
              const path = getAssignmentCollectionPath(); const assignmentsCollection = collection(db, path); const snapshot = await getDocs(assignmentsCollection); 
              snapshot.forEach(doc => { const data = doc.data(); const createdAt = data.createdAt?.toDate().toISOString() || null; exportObj.assignments.push({ id: doc.id, ...data, createdAt: createdAt }); });
          } 
          const dataStr = JSON.stringify(exportObj, null, 2); const blob = new Blob([dataStr], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `assignment_data_${getTodayDate()}${isOffline ? '_offline' : ''}.json`; document.body.appendChild(link); link.click(); document.body.removeChild(link); URL.revokeObjectURL(url); setAlertMessage(`成功匯出完整備份 (含存簿資料)。`); 
      } catch (e) { console.error("Export failed:", e); setAlertMessage("匯出資料失敗。"); } finally { setLoading(false); } 
  }, [db, userId, setAlertMessage, isOffline, allAssignmentsByDate, bankData, students]);
 
  const handleImportData = useCallback(async (e) => { 
      if (authMode !== 'ADMIN' && !isOffline) { setAlertMessage("權限不足：只有老師可以匯入資料。"); return; } 
      if (!isOffline && (!db || !userId)) { setAlertMessage("請等待應用程式載入並登入後再匯入。"); return; } 
      const file = e.target.files[0]; if (!file) return; setLoading(true); const reader = new FileReader(); 
      reader.onload = async (event) => { 
          try { 
              const json = JSON.parse(event.target.result); 
              if (Array.isArray(json)) { 
                  setAlertMessage("⚠️ 偵測到舊版備份檔。僅能還原作業，無法還原存簿。");
                  if (isOffline) { 
                      let importedCount = 0; const newMap = { ...allAssignmentsByDate }; 
                      json.forEach(item => { 
                          const date = item.assignmentDate || getTodayDate(); const name = (item.assignmentName || "未命名作業").trim(); 
                          if (!newMap[date]) newMap[date] = []; 
                          if (!newMap[date].some(a => a.assignmentName === name)) { 
                              newMap[date].push({ ...item, id: `offline-import-${Date.now()}-${Math.random()}`, assignmentName: name, assignmentDate: date }); 
                              importedCount++; 
                          } 
                      }); 
                      setAllAssignmentsByDate(newMap); 
                  } 
              } else {
                  if (json.bankData) setBankData(json.bankData);
                  if (isOffline && json.allAssignmentsByDate) setAllAssignmentsByDate(json.allAssignmentsByDate);
                  if(isOffline && json.assignments) {
                      const newMap = {};
                      json.assignments.forEach(a => {
                          if(!newMap[a.assignmentDate]) newMap[a.assignmentDate] = [];
                          newMap[a.assignmentDate].push(a);
                      });
                      setAllAssignmentsByDate(newMap);
                  }
                  setAlertMessage("✅ 完整資料還原成功 (含存簿)！");
              }
          } catch (error) { console.error("Import failed:", error); setAlertMessage("匯入失敗：檔案解析錯誤或數據格式不正確。"); } finally { setLoading(false); e.target.value = null; } 
      }; reader.readAsText(file); 
  }, [db, userId, setAlertMessage, allAssignmentsByDate, isOffline, authMode]);

  const rosterMissing = isJg83 && !loadingStudents && students.length === 0;
  const isGlobalLoading = loading || loadingCategories || loadingStudents || rosterMissing;

  useEffect(() => {
    if (isJg83) document.title = `${currentYearConfig.className}訂正作業表`;
  }, [currentYearConfig.className]);
  
  const waitingForClassLayout = !isJg83 && !isOffline && isAuthReady && db && !showLoginScreen
    && puzzlePreferences.displayStatus === 'loading';
  // 一次性跨年放映獨立於版面與作業資料。教師模式及其他班別永遠不啟用。
  const closingNameRef = useRef('');
  useEffect(() => {
    closingNameRef.current = !loadingStudents && rosterDisplayReady ? closingManager(students) : '';
  }, [students, loadingStudents, rosterDisplayReady]);
  const closingEnabled = closingEligibility({ isJg83, authMode, isAuthReady, isAuthenticated, showLoginScreen, isOffline, error });
  useEffect(() => {
    if (!closingEnabled) return;
    return prepareClosing(() => closingNameRef.current);
  }, [closingEnabled]);
  if (!error && (waitingForClassLayout || (isGlobalLoading && !isAuthReady && !isOffline))) {
    return ( 
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-6">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
        <p className="text-3xl text-gray-600 mb-6">{waitingForClassLayout ? '正在讀取班級版面…' : '正在連線至雲端資料庫...'}</p>
        {authTimeout && ( <div className="text-center animate-fade-in"> <p className="text-2xl text-amber-600 mb-4">連線似乎有點慢，或是無法連接到伺服器。</p> <button onClick={handleGoOffline} className="bg-gray-800 hover:bg-gray-900 text-white px-8 py-4 rounded-xl text-3xl font-bold shadow-lg transition transform hover:scale-105 flex items-center gap-3 mx-auto"> <WifiOff className="w-8 h-8" /> 強制進入 (離線/演示模式) </button> </div> )}
      </div> 
    );
  }
 
  if (showLoginScreen || (!isAuthenticated && !loading && !loadingCategories)) {
      return <LoginScreen onAdminLogin={handleAdminLogin} onGuestLogin={handleGuestLogin} isLoading={loadingLogin} errorMsg={loginError} className={isJg83 ? currentYearConfig.className : '六年甲班'} initialMode={showLoginScreen ? 'ADMIN' : 'GUEST'} />;
  }
 
  if (error) {
    return ( <div className="p-8 text-center bg-red-100 border-l-8 border-red-500 text-red-700"> <h2 className="text-3xl font-bold mb-2">發生錯誤 (Error Occurred)</h2> <p className="text-xl whitespace-pre-line">{error}</p> <button onClick={() => window.location.reload()} className="mt-6 bg-red-600 text-white px-6 py-2 rounded-lg text-xl hover:bg-red-700 transition flex items-center justify-center mx-auto"> <RefreshCw className="w-6 h-6 mr-2" /> 重新整理 </button> </div> );
  }

  const selectedSettlementStatus = isJg83 || isOffline ? undefined : settlementDisplayStatus({
    settlement: dailySettlements[selectedDisplayDate], assignments: assignmentsForSelectedDate, students,
    teacher: authMode === 'ADMIN', settlementsReady: isAuthReady && settlementDisplayReady,
    homeworkReady: rosterDisplayReady && !loadingStudents && assignmentDisplayScope === currentAssignmentDisplayScope,
  });
  const confirmationTitle = (
    <h2 ref={confirmationHeading} style={{scrollMarginTop: 16}} className="text-5xl font-bold text-gray-800 flex items-center">
        {isPuzzleView ? <PuzzleSectionIcon section="work" /> : <span className="text-gray-500 mr-3 text-5xl">📋</span>}
        {selectedDisplayDate ? (
            <div className="flex items-center gap-3">
                <span className="text-4xl">{new Date(selectedDisplayDate).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' })} 作業確認表</span>
                {isJg83 && !isOffline && !settlementsReady && (
                    <span role="status" className="text-lg font-semibold text-gray-700">
                        {settlementsError ? '無法讀取結算狀態，請重新整理。' : '正在同步結算狀態…'}
                    </span>
                )}
                {!isCandyView && dailySettlements[selectedDisplayDate]?.isSettled && <span className="px-3 py-1 bg-indigo-100 text-indigo-700 text-lg rounded-full font-bold border border-indigo-200 flex items-center"><Lock className="w-4 h-4 mr-1"/>已發布</span>}
                {authMode === 'ADMIN' && (
                     <button onClick={() => handleEditCurrentDate(selectedDisplayDate)} className="p-2 bg-gray-200 hover:bg-gray-300 rounded-full text-gray-600 hover:text-gray-800 transition shadow-sm" title="修改此日期" disabled={isGlobalLoading}> <Edit className="w-6 h-6" /> </button>
                )}
            </div>
        ) : '請選擇日期'}
    </h2>
  );

  return (
   <DndProvider backend={HTML5Backend}>
   <div className={`min-h-screen flex flex-col overflow-x-hidden ${isCandyView ? 'jg82-candy-page' : 'bg-gray-100'}`}>
     {!isJg83 && gameAwards[0] && <Jg82RewardGame key={gameAwards[0].attemptId} award={gameAwards[0]}
        onOutcome={finishGameReward} onDone={attemptId=>setGameAwards(previous=>previous.filter(item=>item.attemptId!==attemptId))}/>}
     {rewardState && !gameAwards.length && ( <RewardOverlay type={rewardState.type} onClose={() => setRewardState(null)} /> )}
     {authMode === 'ADMIN' && ((!isJg83 && showExamSettings) || (isCandyView && candySettingsSection !== null)) && (
       <Jg82TeacherManagement
         key={isCandyView ? 'candy' : 'puzzle'}
         close={() => {
           setShowExamSettings(false);
           setCandySettingsSection(null);
         }}
         report={<AllMissingAssignmentsModal students={students} allAssignmentsByDate={allAssignmentsByDate}
                                             selectedAcademicYear={selectedAcademicYear} embedded />}
         tags={puzzlePreferences.tags ?? categories.map(category => category.name)}
         onSaveTags={puzzlePreferences.saveTags} exportData={handleExportData}
         importData={handleImportData} sync={handleVoyageImport}
         deadline={deadlineAvailable && <DeadlineEditor settings={deadline}
           students={students} assignments={allAssignmentsByDate[homeworkDate(new Date())] || []} close={() => { setShowExamSettings(false); setCandySettingsSection(null); }} />}
         gameRewardSettings={deadlineAvailable && <GameRewardEditor settings={deadline} students={students}
           close={()=>{setShowExamSettings(false);setCandySettingsSection(null);}}/>}
         initialSection={isCandyView ? candySettingsSection : isPuzzleView ? 0 : 6}
         title={isCandyView ? '系統設定' : undefined}
         dateManagement={isCandyView && <section className="jg82-candy-date-settings">
           <h3>日期管理</h3>
           <p>選定日期：{selectedDisplayDate || '尚未選擇'}。已發布日期不可刪除。</p>
           <div>
             <button type="button" disabled={isGlobalLoading || isDaySettled || !availableDates.includes(selectedDisplayDate)}
                     onClick={handleDeleteDateAssignments}>刪除日期</button>
             <button type="button" disabled={isGlobalLoading} onClick={handleDeleteMonthAssignments}>刪除月份</button>
             <button type="button" disabled={isGlobalLoading} onClick={handleDeleteSemesterAssignments}>刪除學期</button>
           </div>
         </section>}
         examSettings={{ ...examSettings, start:termStart, end:termEnd }} />
     )}

     {showBankModal && ( <StudentBankModal bankData={bankData} onClose={() => setShowBankModal(false)} onUpdateBalance={updateBankBalance} setBankBalancedDirectly={setBankBalancedDirectly} authMode={authMode} students={students} selectedSemester={selectedSemester} toggleClaimedSemester={toggleClaimedSemester} puzzleView={usesJg82ClassTools} auth={auth} isOffline={isOffline} selectedAcademicYear={selectedAcademicYear} /> )}
     {dashboardStudent && ( <StudentHistoryModal student={dashboardStudent} allAssignmentsByDate={allAssignmentsByDate} bankBalance={bankData[dashboardStudent.id]} semesterId={selectedSemester} puzzleView={isPuzzleView} onClose={() => setDashboardStudent(null)} /> )}
     {confirmationModal && ( <ConfirmationModal title={confirmationModal.title} message={confirmationModal.message} onConfirm={executeDelete} onCancel={() => setConfirmationModal(null)} confirmTitle={confirmationModal.confirmTitle} confirmColor={confirmationModal.confirmColor} puzzleView={usesJg82ClassTools} /> )}
     
     {missingStudent && missingStudent.missingCount > 0 && ( <MissingDetailsModal onJump={jumpToMissing} student={students.find(s => s.id === missingStudent.id)} missingStats={studentMissingStats} onClose={closeMissingDetails} handleDeleteStudentGlobalData={handleDeleteStudentGlobalData} auth={auth} db={db} userId={userId} allAssignmentsByDate={allAssignmentsByDate} setAlertMessage={setAlertMessage} isOffline={isOffline} authMode={authMode} updateBankBalance={updateBankBalance} setRewardState={setRewardState} puzzleView={isPuzzleView} /> )}
    {syncData && (
      <SyncTasksModal 
        candidates={syncData.candidates} 
        sourceDate={syncData.date}
        onConfirm={items => {
          const names = items.map(item => item.name);
          if (!manualAssignmentTags || names.length > 0) executeCreateAssignments(syncData.targetDate, names);
          else if (syncData.creatingDate) createEmptyAssignmentDate(syncData.targetDate);
          setSyncData(null);
        }}
        onClose={() => {
          if (!manualAssignmentTags) executeCreateAssignments(syncData.targetDate, categories.map(c => c.name));
          else if (syncData.creatingDate) createEmptyAssignmentDate(syncData.targetDate);
          setSyncData(null);
        }}
      />
    )}     
      {showAllMissingModal && ( 
        <AllMissingAssignmentsModal 
          students={students}
          allAssignmentsByDate={allAssignmentsByDate} 
          onClose={() => setShowAllMissingModal(false)} 
          selectedAcademicYear={selectedAcademicYear}
        /> 
      )}
 
     <div className={`shadow-xl w-full flex flex-col h-full print:hidden ${isCandyView ? '' : 'bg-white'} ${isPuzzleView ? 'v16-app jg82-live-puzzle' : ''}`}>
       {isPuzzleView ? (
         <header className="jg82-puzzle-header">
           <div className="jg82-puzzle-heading">
             <Jg82SoundCheck enabled={closingEnabled}/>
             <div className="jg82-brandmark">
               <PuzzleMark />
               <time dateTime="2026-12-31" aria-label="版本 12.31.26" title="12.31.26｜版本更新">12.31.26</time>
             </div>
             <div>
               <h1>學習拼圖 <small>JG82 六甲</small></h1>
               <p>學而不思則罔，思而不學則殆。 <small>孔子《論語・為政》</small></p>
             </div>
           </div>
           <div className="jg82-puzzle-controls">
             <div className="jg82-puzzle-role">
               {authMode === 'ADMIN' && (
                 <Jg82Puzzle.AppearanceSwitch appearance={puzzlePreferences.appearance} select={puzzlePreferences.setAppearance}
                     disabled={puzzlePreferences.displayStatus !== 'ready' || puzzlePreferences.savingAppearance} />
               )}
               <Jg82Candy.AccountButton teacher={authMode === 'ADMIN'} accountAction={authMode === 'ADMIN' ? handleLogout : () => setShowLoginScreen(true)} />
             </div>
             <div className="jg82-school-term">
               <select aria-label="學年" value={selectedAcademicYear} onChange={handleAcademicYearChange} disabled={isGlobalLoading}>
                 {Object.keys(ACADEMIC_YEARS).map(year => <option key={year} value={year}>{year} 學年度</option>)}
               </select>
               <select aria-label="學期" value={selectedSemester} onChange={event => setSelectedSemester(event.target.value)} disabled={isGlobalLoading}>
                 {semesters.map(term => <option key={term.id} value={term.id}>{term.id === 'S1' ? '上學期' : '下學期'}</option>)}
               </select>
             </div>
           </div>
           <div className="jg82-clock-links">
             <Jg82HeaderLinks teacher={authMode === 'ADMIN'} />
             <Jg82Toolbar.Clock theme="puzzle" />
           </div>
         </header>
       ) : isCandyView ? (
         <Jg82Candy.Header teacher={authMode === 'ADMIN'} className={currentYearConfig.className}
           soundCheck={<Jg82SoundCheck enabled={closingEnabled}/>}
           appearance={puzzlePreferences.appearance} setAppearance={puzzlePreferences.setAppearance}
           switchDisabled={puzzlePreferences.displayStatus !== 'ready' || puzzlePreferences.savingAppearance}
           accountAction={authMode === 'ADMIN' ? handleLogout : () => {
             setLoginError(''); setLoadingLogin(false); setShowLoginScreen(true);
           }}
           period={<>
             <select aria-label="學年度" value={selectedAcademicYear} onChange={handleAcademicYearChange} disabled={isGlobalLoading}>
               {Object.entries(ACADEMIC_YEARS).map(([year, config]) => <option key={year} value={year}>{config.label}</option>)}
             </select>
             <select aria-label="學期" value={selectedSemester} onChange={event => setSelectedSemester(event.target.value)} disabled={isGlobalLoading}>
               {semesters.map(term => <option key={term.id} value={term.id}>{term.id === 'S1' ? '上學期' : '下學期'}</option>)}
             </select>
           </>} />
       ) : <header className="p-4 sm:p-6 text-center border-b border-gray-200 bg-white relative overflow-hidden shrink-0">
         {isOffline && ( <div className="absolute top-0 left-0 w-full bg-gray-800 text-white text-center py-2 text-xl font-bold tracking-wider z-10"> ⚠️ 目前為離線演示模式 (Guest Mode) </div> )}
          {isJg83 ? authMode === 'ADMIN' ? (
              <button onClick={handleLogout} className="absolute top-4 left-4 flex items-center gap-2 px-4 py-2 bg-red-100 hover:bg-red-200 rounded-lg text-red-700 font-bold transition z-20" title="登出系統"><LogOut className="w-5 h-5" />登出 (老師)</button>
          ) : (
              <button onClick={() => { setLoginError(''); setLoadingLogin(false); setShowLoginScreen(true); }} className="absolute top-4 left-4 flex items-center gap-2 px-4 py-2 bg-blue-100 hover:bg-blue-200 rounded-lg text-blue-700 font-bold transition z-20" title="輸入老師帳號密碼"><Key className="w-5 h-5" />老師登入</button>
          ) : (
            <div className={`jg82-bears-header-tools ${isOffline ? 'mt-8' : ''}`}>
              <div className="jg82-mode-actions">
                <Jg82SoundCheck enabled={closingEnabled}/>
                {authMode === 'ADMIN' ? (
                  <>
                    <Jg82Puzzle.AppearanceSwitch appearance={puzzlePreferences.appearance} select={puzzlePreferences.setAppearance}
                        disabled={puzzlePreferences.displayStatus !== 'ready' || puzzlePreferences.savingAppearance} />
                    <Jg82Candy.AccountButton teacher accountAction={handleLogout}/>
                  </>
                ) : (
                  <Jg82Candy.AccountButton teacher={false} accountAction={() => { setLoginError(''); setLoadingLogin(false); setShowLoginScreen(true); }}/>
                )}
              </div>
              <div className="jg82-clock-links">
                <Jg82HeaderLinks teacher={authMode === 'ADMIN'} />
                <Jg82Toolbar.Clock />
              </div>
            </div>
          )}
 
         <div className={`flex items-center justify-center text-5xl font-extrabold text-gray-900 mb-2 ${isOffline ? 'mt-8' : ''}`}><span className="text-6xl mr-3">🐼</span><span className="text-5xl">{currentYearConfig.className}訂正作業表</span><span className="text-6xl ml-3">🐻‍❄️</span></div>
         {isJg83 && <p className="text-3xl text-gray-600 mb-4"> {new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long' })}</p>}
         <p className={`text-xl text-gray-500 font-bold ${isJg83 ? `absolute right-4 z-30 transition-all ${authMode === 'ADMIN' ? 'top-20' : 'top-4'}` : ''}`}> 版本: {VERSION}</p>
       </header>}
       {rosterMissing && <p role="status" className="p-4 text-center text-2xl font-bold text-amber-800">83 屆學生名單尚未載入。請確認新班 Firebase 的名單與讀取權限。</p>}
       {alertMessage && ( <CustomAlert message={alertMessage} onClose={() => setAlertMessage(null)} puzzleView={usesJg82ClassTools} /> )}
       
       <div className={`flex-1 overflow-x-hidden relative flex flex-col ${isCandyView ? 'jg82-candy-main' : 'bg-gray-50 p-4'}`}>
           {isPuzzleView ? (
             <Jg82Toolbar.Controls
               months={filteredMonths} month={selectedMonth} setMonth={setSelectedMonth} dates={displayedDates} settlementStatuses={dateSettlementStatuses}
               day={selectedDisplayDate} start={academicStart} end={academicEnd}
               selectDay={date => {
                 const month = date.slice(5, 7);
                 setSelectedDisplayDate(date);
                 setSelectedMonth(month);
                 setSelectedSemester(month >= '02' && month <= '07' ? 'S2' : 'S1');
               }}
               teacher={authMode === 'ADMIN'} busy={isGlobalLoading} settled={isDaySettled}
               hasDate={availableDates.includes(selectedDisplayDate)}
               addDate={() => handleAddNewDate(selectedDisplayDate)} deleteDate={handleDeleteDateAssignments}
               broadcast={() => setShowBroadcastEditor(true)} manage={() => setShowExamSettings(true)}
             />
           ) : isCandyView ? (
             <>
               <Jg82Candy.Actions title={confirmationTitle} teacher={authMode === 'ADMIN'} busy={isGlobalLoading}
                 hasAssignments={assignmentsForSelectedDate.length > 0} settled={isDaySettled} pendingCount={pendingSettlementCount}
                 ready={!jg82BankEnabled || isOffline || settlementsReady} settlementStatus={selectedSettlementStatus}
                 openBank={() => setShowBankModal(true)} publish={handleBatchSettlement}
                 openBroadcast={() => setShowBroadcastEditor(true)} openSettings={setCandySettingsSection} />
               <Jg82Candy.Dates months={filteredMonths} month={selectedMonth} setMonth={setSelectedMonth}
                 dates={displayedDates} completedDates={candyCompletedDates} settlementStatuses={dateSettlementStatuses} day={selectedDisplayDate}
                 start={academicStart} end={academicEnd} teacher={authMode === 'ADMIN'} busy={isGlobalLoading}
                 selectDay={setSelectedDisplayDate} addDate={handleAddNewDate} />
               <Jg82Candy.Tags teacher={authMode === 'ADMIN'} tags={puzzlePreferences.tags ?? categories.map(category => category.name)}
                 addTag={name => handleAddNewAssignment({name})} hasAssignment={name => Boolean(assignmentMap[name])}
                 hasDate={availableDates.includes(selectedDisplayDate)} selectedDay={selectedDisplayDate}
                 busy={isGlobalLoading} canSetAll={!isGlobalLoading && !isDaySettled && assignmentsForSelectedDate.length > 0 && students.length > 0}
                 setAll={handleSetAllSubmissions} addAssignment={() => handleAddNewAssignment()}
                 focused={Boolean(focusedStudentId)} clearFocus={() => setFocusedStudentId(null)}
                 openTagSettings={() => setCandySettingsSection(1)} />
             </>
           ) : <>
           <div className="flex items-center gap-4 mb-4 w-full flex-nowrap overflow-x-auto py-1">
          <div className="flex items-center gap-3 flex-nowrap shrink-0">
            <label className="font-extrabold text-gray-800 whitespace-nowrap text-3xl">學年：</label>
            <select
              value={selectedAcademicYear}
              onChange={handleAcademicYearChange}
              className="p-3 text-3xl font-bold border-2 border-gray-300 rounded-xl bg-white shadow-sm"
              disabled={isGlobalLoading}
            >
              {Object.keys(ACADEMIC_YEARS).map((yearKey) => (
                <option key={yearKey} value={yearKey}>
                  {ACADEMIC_YEARS[yearKey].label}
                </option>
              ))}
            </select>

            <label className="font-extrabold text-gray-800 whitespace-nowrap text-3xl ml-2">學期：</label>
            <select
              value={selectedSemester}
              onChange={(e) => setSelectedSemester(e.target.value)}
              className="p-3 text-3xl font-bold border-2 border-gray-300 rounded-xl bg-white shadow-sm"
              disabled={isGlobalLoading}
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            <label className="font-extrabold text-gray-800 whitespace-nowrap text-3xl ml-2">月份：</label>
            <select 
              value={selectedMonth} 
              onChange={(e) => setSelectedMonth(e.target.value)} 
              className="p-3 text-3xl font-bold border-2 border-gray-300 rounded-xl shadow-sm" 
              disabled={isGlobalLoading} 
              style={{ backgroundColor: months.find((m) => m.id === selectedMonth)?.color || 'white' }}
            >
              {filteredMonths.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 flex-nowrap shrink-0 ml-4">
            <button onClick={() => setShowBankModal(true)} className="px-5 py-3 text-3xl font-bold rounded-xl text-white bg-green-600 hover:bg-green-700 transition duration-150 shadow-md flex items-center justify-center whitespace-nowrap" disabled={isGlobalLoading}>
              <BookOpen className="h-8 w-8 mr-2" />訂正存簿
            </button>
            {authMode === 'ADMIN' && (
              <>
                {deadlineAvailable && !usesJg82ClassTools && <button type="button" onClick={() => setShowExamSettings(true)}
                  className="px-4 py-3 text-2xl font-bold text-white bg-teal-700 rounded-xl">作業截止時間</button>}
                <button
                  onClick={handleBatchSettlement}
                  className={`px-5 py-3 text-3xl font-bold rounded-xl text-white transition duration-150 shadow-md flex items-center justify-center whitespace-nowrap ${!isJg83 && isDaySettled && pendingSettlementCount ? 'jg82-bears-action-pending' : dailySettlements[selectedDisplayDate]?.isSettled ? 'bg-gray-500 hover:bg-gray-600' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                  disabled={isGlobalLoading}
                  title={dailySettlements[selectedDisplayDate]?.isSettled ? "點擊以補發給新完成的學生" : "結算並發放銀幣給全對學生"}
                >
                  {dailySettlements[selectedDisplayDate]?.isSettled ? <><Lock className="h-8 w-8 mr-2" />{!isJg83 && pendingSettlementCount ? `待補發（${pendingSettlementCount}人）` : '已發布(可補發)'}</> : <><Megaphone className="h-8 w-8 mr-2" />結算發布</>}
                </button>
                <button
                  onClick={() => setShowBroadcastEditor(true)}
                  className="px-5 py-3 text-3xl font-bold rounded-xl text-white bg-purple-700 hover:bg-purple-800 transition duration-150 shadow-md flex items-center justify-center whitespace-nowrap"
                  disabled={isGlobalLoading}
                >
                  <Megaphone className="h-8 w-8 mr-2" />全域廣播
                </button>
              </>
            )}
          </div>
        </div>            
           <div className="flex flex-wrap gap-2 mb-4 overflow-x-auto pb-2 shrink-0">
               {displayedDates.map(date => ( <DateTab key={date} date={date} isSelected={date === selectedDisplayDate} onClick={setSelectedDisplayDate} onEdit={() => handleEditCurrentDate(date)} authMode={authMode} settlementStatus={dateSettlementStatuses[date]} /> ))}
           </div>
          <div className="flex flex-wrap items-center justify-between w-full gap-4 mb-6 shrink-0 bg-white/80 p-5 rounded-[2.5rem] border border-gray-200 shadow-md">
                <div className="flex items-center gap-2 bg-white p-2 rounded-2xl shadow-inner border border-gray-200 shrink-0">
                  <input 
                    id="newAssignmentDate" 
                    type="date" 
                    min={isJg83 ? academicStart : undefined}
                    max={isJg83 ? academicEnd : undefined}
                    value={newAssignmentDate} 
                    onChange={handleNewAssignmentDateChange} 
                    className="p-2 text-3xl border-none font-bold w-[230px] focus:ring-0 outline-none text-gray-700" 
                  />
                  <button 
                    onClick={() => handleAddNewDate()}
                    className="px-6 py-3 bg-yellow-500 text-white rounded-xl text-2xl font-black hover:bg-yellow-600 transition-all active:scale-95 shadow-md whitespace-nowrap"
                    disabled={isGlobalLoading || !newAssignmentDate || (manualAssignmentTags && authMode !== 'ADMIN' && !isOffline)}
                  > 
                    + 新增日期 
                  </button>
                </div>

                <div className="flex flex-1 items-center gap-3 justify-center min-w-[600px]">
                  {authMode === 'ADMIN' && (
                    <button 
                      onClick={async () => {
                        const res = await syncFromVoyageLog(selectedDisplayDate);
                        if(res) setSyncData({ targetDate: selectedDisplayDate, ...res });
                        else alert("找不到前一天的日誌紀錄。");
                      }} 
                      className="flex-1 max-w-[250px] px-4 py-4 bg-emerald-600 text-white rounded-xl text-2xl font-black flex items-center justify-center gap-2 hover:bg-emerald-700 transition-all shadow-md active:scale-95"
                    >
                      <DownloadCloud className="w-8 h-8"/> 同步任務
                    </button>
                  )}
                  
                  <button 
                    onClick={handleExportData} 
                    className="flex-1 max-w-[250px] px-4 py-4 bg-fuchsia-600 text-white rounded-xl text-2xl font-black flex items-center justify-center gap-2 hover:bg-fuchsia-700 transition-all shadow-md active:scale-95"
                  >
                    <Download className="w-6 h-6" />匯出
                  </button>

                  <button 
                    onClick={() => setShowAllMissingModal(true)} 
                    className="flex-1 max-w-[250px] px-4 py-4 bg-orange-500 text-white rounded-xl text-2xl font-black flex items-center justify-center gap-2 hover:bg-orange-600 transition-all shadow-md active:scale-95"
                  >
                    <FileText className="w-6 h-6" />未完成總表
                  </button>

                  {authMode === 'ADMIN' && (
                    <div className="flex-1 max-w-[250px] relative">
                        <input type="file" id="importFile" accept="application/json" onChange={handleImportData} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" disabled={isGlobalLoading} />
                        <button onClick={() => document.getElementById('importFile').click()} className="w-full px-4 py-4 bg-cyan-600 text-white rounded-xl text-2xl font-black flex items-center justify-center gap-2 hover:bg-cyan-700 transition-all shadow-md active:scale-95">
                          <Upload className="w-6 h-6" />匯入
                        </button>
                    </div>
                  )}
                </div>

                {authMode === 'ADMIN' && (
                    <div className="flex items-center gap-2 shrink-0">
                        <ProtectedButton onClick={() => handleDeleteDateAssignments()} className="px-5 py-3 text-2xl font-bold bg-gray-900 text-white rounded-xl flex items-center gap-1 shadow-lg hover:bg-black transition-all active:scale-95 border-b-4 border-gray-700">🧨 刪除日期</ProtectedButton>
                        <ProtectedButton onClick={() => handleDeleteMonthAssignments()} className="px-5 py-3 text-2xl font-bold bg-amber-800 text-white rounded-xl flex items-center gap-1 shadow-lg hover:bg-amber-900 transition-all active:scale-95 border-b-4 border-amber-950">💣 刪除月份</ProtectedButton>
                        <ProtectedButton onClick={() => handleDeleteSemesterAssignments()} className="px-5 py-3 text-2xl font-bold bg-rose-600 text-white rounded-xl flex items-center gap-1 shadow-lg hover:bg-rose-700 transition-all active:scale-95 border-b-4 border-rose-800">☢️ 刪除學期</ProtectedButton>
                    </div>
                )}
          </div>
          </>}
            {!isCandyView && <div className={`flex flex-wrap justify-between items-center gap-4 mb-6 shrink-0 ${isPuzzleView ? 'jg82-work-heading' : ''}`}>
                {isPuzzleView ? (
                    <div className="jg82-work-context">
                        {confirmationTitle}
                        {authMode === 'ADMIN' && availableDates.includes(selectedDisplayDate) && (
                            <div className="jg82-quick-tags" role="group" aria-label="作業標籤">
                                {(puzzlePreferences.tags ?? categories.map(category => category.name)).map(name => (
                                    <button key={name} type="button" onClick={() => handleAddNewAssignment({name})}
                                        disabled={isGlobalLoading || Boolean(assignmentMap[name])}>{name}</button>
                                ))}
                            </div>
                        )}
                    </div>
                ) : confirmationTitle}
               <div className="flex items-center gap-4">
                   {isPuzzleView && (
                       <Jg82Toolbar.WorkActions
                           teacher={authMode === 'ADMIN'} busy={isGlobalLoading} settled={isDaySettled}
                           hasAssignments={assignmentsForSelectedDate.length > 0}
                           pendingCount={pendingSettlementCount}
                           openBank={() => setShowBankModal(true)} publish={handleBatchSettlement}
                       />
                   )}
                   {(authMode === 'ADMIN' || (isJg83 && isOffline)) && (
                       <div className="flex flex-wrap items-center gap-2">
                           <button onClick={() => handleSetAllSubmissions(false)} disabled={isGlobalLoading || isDaySettled || !assignmentsForSelectedDate.length || !students.length} className="jg82-bulk-action jg82-bulk-cross px-4 py-3 text-2xl font-bold rounded-lg bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 shadow-md" aria-label={!isJg83 ? "全X，將本日全班作業設為未完成" : undefined} title="將目前日期全班所有作業設為紅色叉叉（未發布日期適用）">{isPuzzleView ? <SquareX aria-hidden="true" /> : !isJg83 ? "全X" : <><X className="h-7 w-7" />全部紅色 ✕</>}</button>
                           <button onClick={() => handleSetAllSubmissions(true)} disabled={isGlobalLoading || isDaySettled || !assignmentsForSelectedDate.length || !students.length} className="jg82-bulk-action jg82-bulk-check px-4 py-3 text-2xl font-bold rounded-lg bg-green-100 text-green-700 hover:bg-green-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 shadow-md" aria-label={!isJg83 ? "全✓，將本日全班作業設為已完成" : undefined} title="將目前日期全班所有作業設為綠色勾勾（未發布日期適用）">{isPuzzleView ? <SquareCheck aria-hidden="true" /> : !isJg83 ? "全✓" : <><Check className="h-7 w-7" />全部綠色 ✓</>}</button>
                           {isPuzzleView && authMode === 'ADMIN' && (
                               <Jg82Puzzle.Switch mono={puzzlePreferences.mono} select={puzzlePreferences.setMono} />
                           )}
                           {!isPuzzleView && isDaySettled && <span className="text-lg text-gray-600">已發布，請逐格調整</span>}
                       </div>
                   )}
                   {focusedStudentId && ( <button onClick={() => setFocusedStudentId(null)} className="px-5 py-3 text-3xl font-medium rounded-lg text-white bg-gray-600 hover:bg-gray-700 transition duration-150 shadow-md flex items-center"> <Eye className="h-8 w-8 mr-2" /> 顯示全部學生 </button> )}
                   {isPuzzleView && authMode === 'ADMIN' && (
                       <button type="button" className="jg82-tool-assignment" onClick={() => handleAddNewAssignment()}
                               disabled={isGlobalLoading || !selectedDisplayDate} aria-label="新增作業" title="新增作業">
                           <FilePlus aria-hidden="true" />
                       </button>
                   )}
                   {!isPuzzleView && (isJg83 || authMode === 'ADMIN') && (
                       <button onClick={() => handleAddNewAssignment()} className={`px-5 py-3 text-3xl font-medium rounded-lg text-white transition duration-150 shadow-md flex items-center ${isGlobalLoading ? 'bg-blue-300 cursor-not-allowed' : 'bg-blue-400 hover:bg-blue-500'}`} disabled={isGlobalLoading || !selectedDisplayDate}><svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>新增作業</button>
                   )}
               </div>
            </div>}
 
            {isJg83 && manualAssignmentTags && (authMode === 'ADMIN' || isOffline) && availableDates.includes(selectedDisplayDate) && categories.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 mb-4" aria-label="作業標籤" role="group">
                    <span className="text-xl font-bold text-gray-700">作業標籤</span>
                    {categories.map(category => (
                        <button key={category.id} type="button"
                            onClick={() => handleAddNewAssignment(category)}
                            disabled={isGlobalLoading || Boolean(assignmentMap[category.name])}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xl font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50">
                            {category.name}
                        </button>
                    ))}
                </div>
            )}
            {assignmentsForSelectedDate.length === 0 && selectedDisplayDate !== '' && ( <div className="text-center p-12 bg-gray-50 rounded-xl shadow-inner"><svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-16 w-16 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg><h3 className="mt-4 text-3xl font-medium text-gray-900">該日無作業紀錄。</h3><p className='text-3xl text-gray-600 mt-2'>{manualAssignmentTags && availableDates.includes(selectedDisplayDate) && (authMode === 'ADMIN' || isOffline) ? '點選作業標籤，新增今天要訂正的項目。' : '請選擇左側的日期標籤，或在上方輸入日期並點擊「新增日期」。'}</p></div> )}
            
            {isPuzzleView ? (
              assignmentsForSelectedDate.length > 0 && selectedDisplayDate && <div className="jg82-puzzle-work">
                <Jg82Puzzle.Board day={selectedDisplayDate} students={students} tasks={assignmentsForSelectedDate}
                  focus={focusedStudentId} setFocus={setFocusedStudentId} history={setDashboardStudent}
                  byName={assignmentMap} pending={pendingCorrections} disabled={isGlobalLoading}
                  toggle={handleToggleSubmission} mono={puzzlePreferences.mono}
                  header={{isGlobalLoading,handleDeleteAssignment,handleEditSave:handleEditAssignmentName,handleMoveAssignment,
                    setEditingAssignmentId,setEditingAssignmentName,editingAssignmentId,editingAssignmentName,authMode}} />
              </div>
            ) : (!isCandyView || assignmentsForSelectedDate.length > 0) && <div className={isCandyView ? 'jg82-candy-table' : 'w-full max-w-[100vw] relative border border-gray-300 rounded-lg shadow-xl overflow-auto h-[90vh] min-h-[500px] mb-8 bg-white'}>
                <div className="min-w-full">
                    {assignmentsForSelectedDate.length > 0 && selectedDisplayDate !== '' && (
                         <table className="divide-y divide-gray-300 min-w-full w-max">
                            <thead className="bg-gray-100 sticky top-0 z-40">
                                <tr>
                                    <th className="px-2 py-4 text-3xl font-semibold uppercase tracking-wider text-gray-600 border-r border-gray-300 sticky left-0 top-0 z-50 bg-gray-100 text-center shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]" style={{ minWidth: '100px', width: '100px', maxWidth: '100px' }}>座號</th>
                                    <th className="px-2 py-4 text-3xl font-semibold uppercase tracking-wider text-gray-600 sticky top-0 left-[100px] z-50 bg-gray-100 text-center shadow-[4px_0_10px_-2px_rgba(0,0,0,0.3)] border-r-4 border-gray-300" style={{ minWidth: '128px', width: '128px', maxWidth: '128px' }}>姓名</th>
                                    {assignmentsForSelectedDate.map((assignment) => (
                                        <AssignmentHeader key={assignment.id} assignment={assignment} isGlobalLoading={isGlobalLoading} handleDeleteAssignment={handleDeleteAssignment} handleEditSave={handleEditAssignmentName} handleMoveAssignment={handleMoveAssignment} setEditingAssignmentId={setEditingAssignmentId} setEditingAssignmentName={setEditingAssignmentName} editingAssignmentId={editingAssignmentId} editingAssignmentName={editingAssignmentName} authMode={authMode} />
                                    ))}
                                </tr>
                            </thead>
                            <tbody data-jg82-work={isJg83 ? undefined : isCandyView ? 'candy' : 'bears'}
                                   className={`divide-y divide-gray-200 ${focusedStudentId ? 'bg-blue-50' : 'bg-white'}`}>
                                {(focusedStudentId ? students.filter(s => s.id === focusedStudentId) : students).map((student) => (
                                    <tr key={student.id} className={`group ${focusedStudentId ? 'bg-blue-100' : 'hover:bg-blue-50'}`}>
                                            <td onClick={() => setDashboardStudent(student)} className="px-2 py-4 text-3xl whitespace-normal font-medium text-gray-900 border-r border-gray-300 sticky left-0 z-30 bg-white text-center shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] cursor-pointer group-hover:text-blue-600 group-hover:bg-blue-100 break-words align-middle transition-colors" title="點擊查看學習歷程" style={{ minWidth: '100px', width: '100px', maxWidth: '100px' }}>
                                                {student.id}
                                            </td>
                                            <td onClick={() => setFocusedStudentId(focusedStudentId === student.id ? null : student.id)} className="px-2 py-4 text-3xl whitespace-nowrap text-gray-900 font-semibold sticky left-[100px] z-30 bg-white text-center shadow-[4px_0_10px_-2px_rgba(0,0,0,0.3)] border-r-4 border-gray-300 cursor-pointer group-hover:text-blue-600 group-hover:bg-blue-100 align-middle transition-colors" title={focusedStudentId === student.id ? "點擊以顯示全部學生" : "點擊以只顯示此學生"} style={{ minWidth: '128px', width: '128px', maxWidth: '128px' }}>
                                                {student.name[0] + 'O' + student.name.slice(2)}
                                            </td>
                                            {assignmentsForSelectedDate.map((assignment) => {
                                                const assignmentName = assignment.assignmentName;
                                                const assignmentData = isJg83 && !isOffline ? assignment : assignmentMap[assignmentName];
                                                const pending = pendingCorrections[`${student.id}-${assignment.id}`];
                                                const saving = Boolean(pending);
                                                const status = pending?.nextStatus ?? assignmentData?.submissionStatus[student.id] ?? true;
                                                const showSpinner = saving && pending.nextStatus === undefined;
                                                const overTarget = !isJg83 && status === true
                                                    && assignmentData?.deadlineMissed?.[student.id] === true;
                                                const cursorClass = saving && !showSpinner
                                                    ? 'cursor-default disabled:cursor-default'
                                                    : 'disabled:cursor-not-allowed';
                                                const statusClass = status === true
                                                    ? 'bg-green-200 text-green-700 hover:bg-green-300'
                                                    : status === 'late'
                                                        ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
                                                        : 'bg-white border-4 border-red-300 text-red-500 hover:bg-red-50';
                                                return (
                                                    <td key={`${student.id}-${assignment.id}`} className="px-1 py-4 whitespace-nowrap text-center" style={{ minWidth: '150px' }}>
                                                        <div className="relative inline-block">
                                                            <button onClick={() => handleToggleSubmission(assignment, student.id, status)} disabled={isGlobalLoading || saving || (!isOffline && !settlementsReady)} aria-busy={saving || undefined} data-over-target={overTarget || undefined} title={overTarget ? "超過指定時間完成，仍算準時" : undefined} className={`p-2 rounded-lg transition duration-150 shadow-md relative ${cursorClass} ${statusClass}`} aria-label={showSpinner ? '儲存中' : status === true ? '已完成' : (status === 'late' ? '遲繳' : '待完成')}> {showSpinner ? <RefreshCw className="h-10 w-10 animate-spin" aria-hidden="true" /> : status === false ? ( <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg> ) : ( <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" transform={overTarget ? "translate(3.4 3.4) scale(.66)" : undefined} />{overTarget && <circle cx="10" cy="10" r="9.3" fill="none" stroke="currentColor" strokeWidth="1" />}</svg> )} </button>
                                                        </div>
                                                    </td>
                                                );
                                            })}
                                    </tr>
                                ))}
                            </tbody>
                         </table>
                    )}
                </div>
            </div>}
            
            <div className={isPuzzleView ? 'jg82-home-panel jg82-home-overview' : `mt-12 p-6 bg-gray-50 rounded-xl shadow-inner border border-gray-200 shrink-0 ${isCandyView ? 'jg82-candy-overview' : ''}`}>
                <h2 className="text-4xl font-extrabold text-gray-800 mb-6 flex items-center">
                    {isPuzzleView ? <PuzzleSectionIcon section="overview" /> : <span className="text-5xl mr-3">⚠️</span>}
                    <span className="text-4xl">{isPuzzleView ? '訂正任務總覽' : '全班未訂正統計'}</span>
                </h2>
                <div className={isPuzzleView ? 'jg82-home-cards' : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4'}>
                    {studentMissingStats.map((stat) => {
    // 1. 上下兩半各自依照新的 35 色階取色
    const currentColors = getMissingColorClasses(stat.currentMissingCount);
    const legacyColors = getMissingColorClasses(stat.legacyMissingCount);

    // 2. 找出最嚴重的項目數量 (本次 vs 前次)
    const maxCount = Math.max(stat.currentMissingCount, stat.legacyMissingCount);
    const dominantColors = getMissingColorClasses(maxCount);

    // 3. 外框樣式設定：
    // - 全清空 (0/0)：中立淡灰框 (border-slate-300)
    // - 有欠繳：依照最大欠繳色階上色，並搭配 ring-2 ring-white (白色雙層隔離環，絕不融色)
    const publicStats = !isJg83 && authMode === 'GUEST';
    const covered = publicStats && stat.missingCount > 0 && !revealedMissingStats.has(stat.id);
    const keyboardCard = isPuzzleView || publicStats;
    const canOpenCard = covered || stat.missingCount > 0;
    const displayName = stat.name[0] + 'O' + stat.name.slice(2);
    const openCard = () => {
        if (covered) {
            revealMissingStats(stat.id);
        } else if (stat.missingCount > 0) {
            if (publicStats) stopMissingStatsTimer(stat.id);
            setMissingStudent(stat);
        }
    };
    const cardBorderStyle = covered
        ? 'border-4 border-slate-300 ring-2 ring-white shadow-lg'
        : maxCount > 0
        ? `${dominantColors.border} border-4 ring-2 ring-white shadow-lg` 
        : publicStats ? 'border-4 border-slate-300 shadow-sm' : 'border-2 border-slate-300 shadow-sm';

    const statsContent = (
        <>
            {/* 🌟 上半部：微凸立體面（0 時為白底，有欠繳時套用本次色階） */}
            <div aria-hidden={covered || undefined} className={`${covered ? 'invisible' : ''} flex-1 py-4 flex items-center justify-center shadow-[inset_0_2px_4px_rgba(255,255,255,0.8)] ${
                stat.currentMissingCount === 0 
                    ? 'bg-white text-slate-800' 
                    : `${currentColors.bg} ${currentColors.countText}`
            }`}>
                <p className="text-6xl font-black leading-none drop-shadow-sm font-mono">
                    {stat.currentMissingCount}
                </p>
            </div>

            {/* 🌟 中間物理切槽分割線：灰色雙向邊界 */}
            <div aria-hidden={covered || undefined} className={`${covered ? 'invisible' : ''} w-full border-t-2 border-b border-t-slate-300 border-b-slate-100`}></div>

            {/* 🌟 下半部：內凹儀表槽（0 時為白底，有欠繳時套用前次色階 + 內陰影） */}
            <div aria-hidden={covered || undefined} className={`${covered ? 'invisible' : ''} flex-1 py-3 flex flex-col items-center justify-center shadow-inner ${
                stat.legacyMissingCount === 0 
                    ? 'bg-white text-slate-800' 
                    : `${legacyColors.bg} ${legacyColors.countText}`
            }`}>
                <span className={`text-xl font-bold mb-1 opacity-80 ${
                    stat.legacyMissingCount === 0 ? 'text-slate-400' : legacyColors.text
                }`}>
                    前次累計
                </span>
                <p className="text-6xl font-black leading-none drop-shadow-sm font-mono">
                    {stat.legacyMissingCount}
                </p>
            </div>
        </>
    );

    return (
        <div 
            key={stat.id} 
            role={keyboardCard ? 'button' : undefined}
            tabIndex={keyboardCard && canOpenCard ? 0 : undefined}
            aria-disabled={keyboardCard ? !canOpenCard : undefined}
            aria-label={covered ? displayName + ' 查看資料' : undefined}
            onKeyDown={keyboardCard && canOpenCard ? event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (!event.repeat) openCard();
                }
            } : undefined}
            onClick={openCard}
            className={`relative rounded-3xl cursor-pointer transition-all duration-200 overflow-hidden ${cardBorderStyle} ${publicStats ? 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-slate-600' : 'hover:shadow-2xl hover:-translate-y-1.5 active:translate-y-0.5'} flex flex-col bg-white`}
        >
            {/* 頂部：姓名欄（白底，不搶內部色調） */}
            <div className="py-2 px-3 text-center border-b-2 border-slate-200 bg-white">
                <p className="text-4xl font-black text-slate-800 tracking-wider">
                    {displayName}
                </p>
            </div>

            {publicStats ? (
                <section className="jg82-public-missing-stats relative flex flex-1 flex-col">
                    {statsContent}
                    {covered && (
                        <div aria-hidden="true" className="absolute inset-0 grid place-items-center p-1"
                            style={{ backgroundColor: isCandyView ? 'var(--candy-paper, #fffdf6)' : '#fff' }}>
                            <span className="rounded-full border bg-white/85 px-4 py-2 text-lg font-bold text-slate-700 text-center"
                                style={{ borderColor: isCandyView ? '#dfbda9' : '#cbd5e1' }}>查看資料</span>
                        </div>
                    )}
                </section>
            ) : statsContent}
        </div>
    );
                    })}
                </div>
            </div>
            <MissingColorExplanation puzzleView={isPuzzleView} />
            <MonthlyStudentStats key={puzzlePreferences.appearance} monthlyStats={monthlyStudentStats} months={filteredMonths} puzzleView={isPuzzleView} />
        </div>
        
      {(() => {
          const currentBroadcastId = broadcastData?.timestamp?.toMillis?.() || broadcastData?.message;
          const isBroadcastVisible = broadcastData?.active && currentBroadcastId && currentBroadcastId !== dismissedBroadcastTime;
          
          if (!isBroadcastVisible) return null;
          if (!isJg83 && broadcastData.richMessage?.version === 1) {
            return <Jg82BroadcastNotice broadcast={broadcastData} onDismiss={() => setDismissedBroadcastTime(currentBroadcastId)} />;
          }
          
          const settings = broadcastData.settings || { bgColor: 'bg-amber-400', textColor: 'text-slate-900', fontSize: 80, biauKai: false, textAlign: 'text-center' };
          
          return (
            <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-xl z-[99999] flex items-center justify-center p-4 md:p-8 animate-in fade-in zoom-in duration-300 print:hidden">
              <div className={`${settings.bgColor} rounded-[4rem] shadow-[0_0_100px_rgba(0,0,0,0.5)] p-8 md:p-16 w-full max-w-[95vw] min-h-[80vh] border-[16px] border-white/20 flex flex-col justify-center relative ${settings.textAlign === 'text-left' ? 'items-start' : (settings.textAlign === 'text-right' ? 'items-end' : 'items-center')}`}>
                
                <div className="absolute -top-20 bg-white/20 backdrop-blur-md p-6 rounded-full border-8 border-white/30 shadow-xl animate-bounce left-1/2 -translate-x-1/2">
                  <BellRing size={80} className={settings.textColor}/>
                </div>

                <div className="flex-1 flex items-center justify-center w-full py-12">
                  <p 
                     style={{ 
                         fontSize: `${settings.fontSize}px`, 
                         fontFamily: settings.biauKai ? '"BiauKai", "DFKai-SB", "標楷體", serif' : 'inherit' 
                     }} 
                     className={`font-black ${settings.textColor} ${settings.textAlign || 'text-center'} leading-snug whitespace-pre-wrap break-words w-full max-h-[60vh] overflow-y-auto custom-scrollbar`}
                  >
                     {broadcastData.message}
                  </p>
                </div>

                <button 
                  onClick={() => setDismissedBroadcastTime(currentBroadcastId)} 
                  className={`w-full max-w-2xl bg-black/20 hover:bg-black/40 ${settings.textColor} border-4 border-black/10 text-5xl font-black py-6 rounded-[2.5rem] shadow-xl transition-all active:scale-95 shrink-0 self-center`}
                >
                  我知道了！
                </button>
              </div>
            </div>
          );
      })()}

        {showBroadcastEditor && authMode === 'ADMIN' && usesJg82ClassTools && (
          <Jg82BroadcastEditor
            draft={puzzleBroadcastDraft}
            onDraft={setPuzzleBroadcastDraft}
            onClose={() => setShowBroadcastEditor(false)}
            onPublish={(message, richMessage) => setDoc(doc(db, "broadcasts", "current"), {
              message,
              richMessage,
              settings: legacyBroadcastSettings(richMessage),
              timestamp: serverTimestamp(),
              active: true,
            })}
            onRecall={() => setDoc(doc(db, "broadcasts", "current"), { active: false }, { merge: true })}
          />
        )}

        {showBroadcastEditor && authMode === 'ADMIN' && !usesJg82ClassTools && (
          <div className="fixed inset-0 bg-sky-900/90 backdrop-blur-md z-[100000] flex items-center justify-center p-4 animate-in fade-in print:hidden">
            <div className="bg-white rounded-[3rem] shadow-2xl p-8 md:p-10 w-full max-w-5xl border-8 border-sky-200 flex flex-col max-h-[95vh] relative">
              
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b-4 border-sky-100 pb-4 shrink-0">
                <h2 className="text-4xl font-black text-sky-800 flex items-center gap-3">
                  <Megaphone size={42} /> 全域廣播控制台
                </h2>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 bg-slate-50 p-1.5 rounded-full border border-slate-200 shadow-inner">
                    {[
                      { bg: 'bg-white', text: 'text-slate-800' },
                      { bg: 'bg-amber-400', text: 'text-slate-900' },
                      { bg: 'bg-rose-600', text: 'text-white' },
                      { bg: 'bg-emerald-500', text: 'text-white' },
                      { bg: 'bg-blue-600', text: 'text-white' },
                      { bg: 'bg-slate-900', text: 'text-yellow-400' }
                    ].map((theme, i) => (
                      <button 
                        key={i}
                        type="button"
                        onClick={() => { setBcBgColor(theme.bg); setBcTextColor(theme.text); }}
                        className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all active:scale-90 shadow-sm ${theme.bg} ${bcBgColor === theme.bg ? 'border-sky-500 scale-110 ring-4 ring-sky-200' : 'border-slate-300 hover:scale-105'}`}
                        title="套用主題"
                      >
                        <span className={`text-xl font-black ${theme.text}`}>A</span>
                      </button>
                    ))}
                  </div>

                  <button 
                    type="button"
                    onClick={() => setShowBroadcastEditor(false)}
                    aria-label="關閉廣播"
                    className="p-2.5 text-slate-400 hover:text-red-500 bg-slate-100 hover:bg-red-50 rounded-full transition-colors"
                  >
                    <X size={28} />
                  </button>
                </div>
              </div>
              
              <div className="flex flex-col gap-6 overflow-y-auto pr-2 custom-scrollbar shrink">
                <div className="flex flex-col gap-2">
                  <label className="text-2xl font-bold text-slate-600 flex items-center gap-2">
                    <Type size={28} /> 廣播內容與即時預覽
                  </label>
                  <textarea 
                    value={broadcastInput} 
                    onChange={e => setBroadcastInput(e.target.value)} 
                    style={{ 
                      fontSize: `${bcFontSize}px`,
                      fontFamily: bcBiauKai ? '"DFKai-SB", "BiauKai", "標楷體", "Kaiti TC", "KaiTi", serif' : 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                    }}
                    className={`w-full min-h-[260px] p-6 md:p-8 border-4 border-slate-200 rounded-[2rem] font-black focus:outline-none focus:border-sky-400 transition-all shadow-inner ${bcBgColor} ${bcTextColor} ${bcAlign}`} 
                    placeholder="請輸入要廣播給全班的任務或提醒..."
                  />
                </div>

                <div className="bg-slate-50 p-6 rounded-[2rem] border-2 border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <label className="text-2xl font-bold text-slate-600 block">字體設定</label>
                    <div className="flex items-center gap-3">
                      <button 
                        type="button"
                        onClick={() => setBcBiauKai(!bcBiauKai)} 
                        className={`flex-1 py-3.5 rounded-2xl text-2xl font-bold transition-all border-2 ${bcBiauKai ? 'bg-sky-500 text-white border-sky-600 shadow-md' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}`}
                      >
                        切換標楷體
                      </button>
                      <div className="flex items-center bg-white border-2 border-slate-300 rounded-2xl overflow-hidden shadow-sm">
                        <button type="button" onClick={() => setBcFontSize(f => Math.max(30, f - 10))} className="p-3.5 hover:bg-slate-100 text-slate-600 transition-colors"><Minus size={24} /></button>
                        <span className="w-16 text-center text-2xl font-black text-slate-800">{bcFontSize}</span>
                        <button type="button" onClick={() => setBcFontSize(f => Math.min(150, f + 10))} className="p-3.5 hover:bg-slate-100 text-slate-600 transition-colors"><Plus size={24} /></button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-2xl font-bold text-slate-600 block">對齊設定</label>
                    <div className="flex items-center gap-2">
                      <button 
                        type="button"
                        onClick={() => setBcAlign("text-left")} 
                        className={`flex-1 py-3.5 rounded-2xl text-2xl font-bold transition-all border-2 ${bcAlign === 'text-left' ? 'bg-sky-500 text-white border-sky-600 shadow-md' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}`}
                      >
                        靠左
                      </button>
                      <button 
                        type="button"
                        onClick={() => setBcAlign("text-center")} 
                        className={`flex-1 py-3.5 rounded-2xl text-2xl font-bold transition-all border-2 ${bcAlign === 'text-center' ? 'bg-sky-500 text-white border-sky-600 shadow-md' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}`}
                      >
                        置中
                      </button>
                      <button 
                        type="button"
                        onClick={() => setBcAlign("text-right")} 
                        className={`flex-1 py-3.5 rounded-2xl text-2xl font-bold transition-all border-2 ${bcAlign === 'text-right' ? 'bg-sky-500 text-white border-sky-600 shadow-md' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}`}
                      >
                        靠右
                      </button>
                    </div>
                  </div>

                </div>
              </div>
              
              <div className="flex gap-4 mt-6 pt-4 border-t-4 border-sky-100 shrink-0">
                <button 
                  type="button"
                  onClick={async () => {
                    if (!broadcastInput.trim()) return;
                    await setDoc(doc(db, "broadcasts", "current"), { 
                      message: broadcastInput.trim(), 
                      timestamp: serverTimestamp(), 
                      active: true, 
                      settings: { bgColor: bcBgColor, textColor: bcTextColor, fontSize: bcFontSize, biauKai: bcBiauKai, textAlign: bcAlign }
                    });
                    setShowBroadcastEditor(false);
                  }} 
                  className="flex-1 bg-sky-500 hover:bg-sky-600 text-white text-3xl font-black py-4 rounded-2xl shadow-xl transition-transform active:scale-95 flex items-center justify-center gap-3"
                >
                  <Megaphone size={34} /> 立即發布全班廣播
                </button>
                <button 
                  type="button"
                  onClick={async () => {
                    await setDoc(doc(db, "broadcasts", "current"), { active: false }, { merge: true });
                    setShowBroadcastEditor(false);
                    setBroadcastInput("");
                  }} 
                  className="px-8 bg-slate-200 hover:bg-slate-300 text-slate-700 text-2xl font-bold py-4 rounded-2xl transition-all border-2 border-slate-300 active:scale-95"
                >
                  收回並清除
                </button>
              </div>

            </div>
          </div>
        )}

     </div>
   </div>
   </DndProvider>
  );
};
 
export default App;
