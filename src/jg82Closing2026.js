// 六甲 2026/12/31 跨年限定。只使用已載入的名冊，不存取 Firebase。
export const CLOSING_AT = Date.parse('2026-12-31T15:50:00+08:00');
export const CLOSING_END = CLOSING_AT + 90000;
export const CLOSING_DAY = Date.parse('2026-12-31T00:00:00+08:00');
export const CLOSING_KEY = 'jg82.20261231.1550.played';
const MEDIA = '/jg82-year-end/2026.mp4';

export function closingEligibility({ isJg83, authMode, isAuthReady, isAuthenticated, showLoginScreen, isOffline, error }) {
  return !isJg83 && authMode === 'GUEST' && isAuthReady && isAuthenticated && !showLoginScreen && !isOffline && !error;
}

export function closingWindow(now) {
  if (now < CLOSING_DAY || now >= CLOSING_END) return 'inactive';
  return now < CLOSING_AT ? 'waiting' : 'play';
}

export function closingManager(students) {
  // 12/31 指定 2 號；使用頁面現有名冊，再次遮蔽姓名，不將姓名寫入程式。
  const chars = Array.from(String(students?.find(s => Number(s.id) === 2)?.name || '').trim());
  return chars.length >= 3 ? chars[0] + 'O' + chars.at(-1) : chars.length === 2 ? chars[0] + 'O' : '';
}

let playedThisPage = false;
function seen() {
  if (playedThisPage) return true;
  try { return localStorage.getItem(CLOSING_KEY) === 'yes'; } catch { return false; }
}
function save() {
  playedThisPage = true;
  try { localStorage.setItem(CLOSING_KEY, 'yes'); } catch { /* 私密模式只記當前頁面 */ }
}

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function showClosing(name, onClose, preparedVideo, preview = false) {
  const dlg = document.createElement('dialog');
  dlg.dataset.jg82Closing = '20261231';
  dlg.setAttribute('aria-label', preview ? '六甲跨年動畫試播' : '六甲跨年驚喜');
  if (preview) dlg.dataset.jg82ClosingPreview = 'true';
  dlg.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#120e23;overflow:hidden;z-index:2147483647';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(100vw,177.777778dvh);aspect-ratio:16/9';
  const video = preparedVideo || document.createElement('video');
  video.playsInline = true; video.preload = 'auto'; video.loop = false;
  if (!video.getAttribute('src')) video.src = MEDIA;
  const overlay = document.createElement('canvas');
  overlay.width = 1670; overlay.height = 940;
  for (const el of [video, overlay]) el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  const g = overlay.getContext('2d');
  function paint() {
    if (!g) return;
    const t = video.currentTime;
    g.clearRect(0,0,1670,940); g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='#203322'; g.font='bold 23px "Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
    g.fillText('今日店長  '+(name() || '—'),305,587,179);
    g.font='bold 43px Arial,sans-serif'; g.lineWidth=2; g.strokeStyle='#fff5e1'; g.fillStyle='#962135';
    const clock = clockFormat.format(new Date());
    g.strokeText(clock,1192,550,194); g.fillText(clock,1192,550,194);
    const q=Math.max(0,Math.min(1,(21.45+(t-7.8)*1.65-26.6)/.74));
    g.globalAlpha=q*q*(3-2*q); g.textBaseline='alphabetic'; g.fillStyle='#a42542';
    g.font='900 27px "Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
    g.fillText('明年見！',838,726,114); g.globalAlpha=1;
  }
  function button(text, css, cb) {
    const b=document.createElement('button'); b.type='button'; b.textContent=text;
    b.style.cssText='position:absolute;z-index:2;border:1px solid #fff8;border-radius:24px;padding:10px 17px;background:#241b3ae8;color:white;font:bold clamp(16px,1.6vw,23px) sans-serif;cursor:pointer;'+css;
    b.onclick=cb; dlg.append(b); return b;
  }
  let disposed=false, raf, endTimer, maxTimer, started=false;
  const previous=document.activeElement;
  function close() {
    if (disposed) return;
    disposed=true; cancelAnimationFrame(raf); clearTimeout(endTimer); clearTimeout(maxTimer);
    video.onplaying=video.onended=video.onerror=null;
    video.pause(); video.removeAttribute('src'); video.load();
    if (dlg.open) dlg.close();
    dlg.remove();
    previous?.focus?.({preventScroll:true});
    onClose();
  }
  stage.append(video,overlay); dlg.append(stage);
  const exit=button(preview ? '結束試播' : '關閉','top:10px;right:10px;opacity:.72',close);
  const control=button('▶ 播放動畫','left:50%;bottom:4%;transform:translateX(-50%)',()=> {
    if (disposed) return;
    video.muted=false;
    if (video.error) video.load();
    play();
  });
  control.hidden=true;
  function fallback(label) { if (!disposed) {control.textContent=label;control.hidden=false;} }
  async function play() {
    try {
      await video.play();
    } catch {
      if (disposed) return;
      video.muted=true;
      try { await video.play(); fallback('開啟聲音'); }
      catch { fallback('▶ 點一下播放'); }
    }
  }
  video.onplaying=()=>{
    if (disposed) return;
    if (!started) {started=true;if (!preview) save();}
    if (video.muted) fallback('開啟聲音'); else control.hidden=true;
  };
  video.onended=()=>{endTimer=setTimeout(close,1500);};
  video.onerror=()=>fallback('影片載入失敗，點此重試');
  dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
  stage.style.background='#120e23';
  document.body.append(dlg);
  dlg.showModal();
  exit.focus({preventScroll:true});
  function tick(){ if(!disposed){paint();raf=requestAnimationFrame(tick);} }
  tick();
  // 有錯誤或自主關閉時不對原畫面留下遮罩。
  maxTimer=setTimeout(close,90000);
  play();
  return close;
}

// 教師試播不消耗學生端的播放資格，不寫入播放紀錄。
export function previewClosing(getName=()=> '', onClose=()=>{}) {
  return showClosing(getName,onClose,null,true);
}

export function prepareClosing(getName=()=> '') {
  if (closingWindow(Date.now()) === 'inactive' || seen()) return ()=>{};
  let closed=false, claiming=false, timer, closeVideo, release, prepared;
  const check=()=>{
    if (closed || claiming) return;
    clearTimeout(timer);
    const now=Date.now(), state=closingWindow(now);
    if (state==='inactive' || seen()) {cleanup();return;}
    if (state==='play' && !document.hidden) {
      claiming=true;
      const launch=()=>{
        if(closed || seen() || closingWindow(Date.now())!=='play' || document.hidden) {
          claiming=false; check(); return;
        }
        closeVideo=showClosing(getName,()=>{save();cleanup();},prepared);
        prepared=null;
      };
      if (navigator.locks?.request) {
        navigator.locks.request(CLOSING_KEY,{ifAvailable:true},async lock=>{
          if (!lock || closed) {cleanup();return;}
          const held=new Promise(resolve=>{release=resolve;});
          launch();
          if(!closed && closeVideo) await held;
        }).catch(()=>{if (!closed && !closeVideo) launch();});
      } else launch();
      return;
    }
    // 學生畫面只在播出前一分鐘預載媒體。不增加任何資料庫監聽或查詢。
    if (!prepared && !document.hidden && now>=CLOSING_AT-60000) {
      prepared=document.createElement('video'); prepared.playsInline=true; prepared.preload='auto';
      prepared.src=MEDIA; prepared.load();
    }
    const boundary=prepared || now>=CLOSING_AT-60000 ? CLOSING_AT : CLOSING_AT-60000;
    const delay=state==='waiting' ? Math.min(15000,Math.max(50,boundary-now)) : 1000;
    timer=setTimeout(check,delay);
  };
  function cleanup(){
    if(closed) return;
    closed=true;clearTimeout(timer);
    document.removeEventListener('visibilitychange',check);
    for(const type of ['pageshow','storage']) window.removeEventListener(type,check);
    if(prepared){prepared.removeAttribute('src');prepared.load();prepared=null;}
    const close=closeVideo;closeVideo=null;close?.();release?.();
  }
  document.addEventListener('visibilitychange',check);
  for(const type of ['pageshow','storage']) window.addEventListener(type,check);
  check();
  return cleanup;
}
