// JG82 學習拼圖：只在指定教室網址運作。原檔由老師選取，不上傳，不存入資料庫。
// The URL fragment never enters an HTTP request. No names or roster in the release.
const EXPECTED = '935fe2db5892a74e6e324d942081a83eea7022a6886a3b9e5c073f674b8fbbaf'
const AT = Date.parse('2026-12-31T15:50:00+08:00')
const LAST = AT + 90000
const KEY = 'jg82.20261231.1550.played'
const PREFIX = '#jg82-1231.'
const MSG = 'closing:jg82:20261231:'
let mounted = false

// Runs only in a separate, opaque-origin, network-disabled frame. No parent DOM access.
function childBridge() {
  const prefix='closing:jg82:20261231:'
  const notify=s=>parent.postMessage(prefix+s,'*')
  let started=false,finished=false
  function finish(){
    if(finished||!started)return
    finished=true
    setTimeout(()=>notify('ended'),2200)
  }
  const players=()=>Array.from(document.querySelectorAll('video'))
  const startButton=()=>{
    const choices=Array.from(document.querySelectorAll('button,[role="button"],input[type=button],a,[id*=start i],[id*=play i]'))
    const label=b=>(b.innerText||b.value||b.getAttribute('aria-label')||'').replace(/\s+/g,'')
    return choices.find(b=>/開始播放|立即播放|開始放映|播放動畫|開始打烊/.test(label(b))&&b.getBoundingClientRect().width>0)
      || choices.find(b=>/^(start|play|playBtn|startBtn|btnPlay|btnStart|startButton|launch)$/i.test(b.id))
      || choices.find(b=>/播放|開始/.test(label(b))&&!/重播|暫停/.test(label(b)))
  }
  if (window.origin !== 'null') return
  window.addEventListener('keydown',e=>{if(started && e.key==='Escape'){e.preventDefault();notify('close')}},true)
  const raw=document.createElement('style')
  raw.textContent='body{margin:0}'
  document.head.appendChild(raw)
  function ready(){
    const btn=startButton()
    if(!btn){notify('invalid');return}
    players().forEach(v=>{v.preload='auto';v.playsInline=true;v.loop=false})
    notify('ready')
  }
  const retry=document.createElement('button')
  retry.type='button'
  retry.style.cssText='display:none!important;position:fixed!important;z-index:2147483647!important;right:18px!important;bottom:16px!important;left:auto!important;top:auto!important;width:auto!important;height:auto!important;transform:none!important;border:2px solid #fff4ce!important;border-radius:36px!important;font:bold clamp(16px,2vw,29px) sans-serif!important;color:white!important;background:#163746ee!important;padding:10px 20px!important;cursor:pointer!important'
  function offer(text){
    retry.textContent=text;retry.style.setProperty('display','block','important')
    if(!retry.isConnected)document.body.appendChild(retry)
  }
  function hide(){retry.style.setProperty('display','none','important')}
  function again(){
    const v=players().find(p=>!p.paused)||players()[0]
    if(v&&(!v.paused||v.muted)){v.muted=false;v.volume=1;hide();v.play().catch(()=>{v.muted=true;offer('點一下播放')});return}
    const b=startButton()
    if(b&&b!==retry)b.click()
    else if(v)v.play().catch(()=>offer('點一下播放'))
  }
  retry.addEventListener('click',again)
  document.addEventListener('playing',e=>{
    if(!started||e.target.tagName!=='VIDEO')return
    const v=e.target
    notify('playing')
    if(v.muted)offer('開啟聲音');else hide()
  },true)
  document.addEventListener('ended',e=>{if(e.target.tagName==='VIDEO')finish()},true)
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.data!==prefix+'start'||started)return
    started=true
    const b=startButton()
    if(b)b.click()
    setTimeout(()=>{
      if(finished)return
      const v=players()[0]
      if(v&&v.paused&&v.currentTime<0.1){
        if(b&&b!==retry&&b.getBoundingClientRect().width>0)b.style.visibility='hidden'
        v.muted=true
        v.play().then(()=>offer('開啟聲音')).catch(()=>offer('點一下播放'))
      } else if(!v&&b&&b.getBoundingClientRect().width>0)offer('點一下播放')
    },1400)
  })
  if(document.readyState==='complete')ready()
  else window.addEventListener('load',ready,{once:true})
}
function seen(){
  try{if(localStorage.getItem(KEY)==='yes')return true}catch{/* Private mode */}
  try{return sessionStorage.getItem(KEY)==='yes'}catch{return false}
}
function save(){
  try{localStorage.setItem(KEY,'yes')}catch{/* Private mode */}
  try{sessionStorage.setItem(KEY,'yes')}catch{/* Current tab only */}
}
export async function prepareClosing(){
  if(mounted||seen()||!location.hash.startsWith(PREFIX)||!globalThis.crypto?.subtle)return
  const token=location.hash.slice(PREFIX.length)
  if(!/^[a-f0-9]{40}\.[a-zA-Z0-9_-]{10}$/.test(token))return
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
  if(Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')!==EXPECTED)return
  const name=new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))
  if(mounted||Date.now()>=LAST||seen())return
  mounted=true
  let closed=false,playing=false,claimed=false,loaded=false,release,frame,timer,loadingTimer,endTimer,prior,fade,hideTimer
  const ac=new AbortController()
  const opts={signal:ac.signal}
  const bar=document.createElement('div')
  bar.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:14px;max-width:96vw;display:flex;align-items:center;gap:12px;z-index:2147483601;padding:10px 14px;background:#113f48;color:#fff9e9;font:700 clamp(14px,1.28vw,22px)/1.45 "Microsoft JhengHei",sans-serif;border:2px solid #ffe1a3;border-radius:18px;box-shadow:0 3px 20px #15252b5c'
  const note=document.createElement('span')
  const picker=document.createElement('input')
  picker.type='file';picker.accept='.html';picker.hidden=true
  const btn=document.createElement('button')
  btn.type='button';btn.textContent='選取 J35 檔案'
  btn.style.cssText='background:#ffdd90;color:#49300d;padding:8px 14px;border:none;border-radius:12px;font:inherit;white-space:nowrap;cursor:pointer'
  const cancel=document.createElement('button')
  cancel.type='button';cancel.textContent='×';cancel.title='取消今天的放映';cancel.setAttribute('aria-label','取消今天的放映')
  cancel.style.cssText='background:transparent;border:0;color:#fff;cursor:pointer;padding:4px;font:22px/1 sans-serif'
  note.textContent='六甲 15:50｜請選 JG83-J35-1231.html，僅本機讀取'
  bar.append(note,btn,picker,cancel)
  document.body.appendChild(bar)
  const dialog=document.createElement('dialog')
  dialog.setAttribute('data-jg82-closing','20261231')
  dialog.setAttribute('aria-label','六甲跨年驚喜')
  dialog.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;width:100dvw;height:100dvh;max-width:none;max-height:none;background:#060f17;border:none;margin:0;padding:0;overflow:hidden;z-index:2147483647'
  const exit=document.createElement('button')
  exit.type='button';exit.textContent='關閉';exit.setAttribute('aria-label','關閉放映')
  exit.style.cssText='position:absolute;top:1.2vh;right:1vw;z-index:2;padding:9px 18px;background:#0b2230dd;border:1px solid #fffd;color:white;font:bold clamp(14px,1.2vw,25px) sans-serif;border-radius:36px;cursor:pointer;transition:opacity .3s'
  function cleanup(){
    if(closed)return
    closed=true;ac.abort()
    for(const h of [timer,loadingTimer,endTimer,fade,hideTimer])clearTimeout(h)
    if(dialog.open)dialog.close()
    frame?.remove();dialog.remove();bar.remove()
    release?.()
    if(prior?.isConnected&&prior!==document.body)prior.focus({preventScroll:true})
  }
  cancel.onclick=exit.onclick=cleanup
  dialog.addEventListener('cancel',cleanup,opts)
  dialog.addEventListener('close',cleanup,opts)
  exit.onmouseenter=()=>{exit.style.opacity='1'}
  exit.onmouseleave=()=>{exit.style.opacity='.3'}
  exit.onfocus=()=>{exit.style.opacity='1'}
  btn.onclick=()=>picker.click()
  function failure(t){
    if(closed)return
    clearTimeout(loadingTimer)
    loaded=false;frame?.remove();frame=null
    note.textContent=t;btn.disabled=false;btn.textContent='重選檔案'
  }
  async function choose(file){
    if(!file||closed||claimed||loaded)return
    if(!/^JG83-J35-1231(?: *\(\d+\))?\.html$/i.test(file.name)||file.size!==10843095){
      failure('請選原始 JG83-J35-1231.html，不是 ZIP 或 MP4');return
    }
    note.textContent='正在檢查教室放映檔…';btn.disabled=true
    const text=await file.text()
    if(closed)return
    if(!/<script\b/i.test(text)||
      !/[A-Za-z0-9+/]{512}/.test(text)){
      failure('無法辨認 J35 放映檔');return
    }
    // Replace the masked manager label in the temporary copy only.
    const masked=/(?:[\u4e00-\u9fff]|\\u[0-9a-fA-F]{4})\s*[OＯ○〇]\s*(?:[\u4e00-\u9fff]|\\u[0-9a-fA-F]{4})/g
    const candidates=new Set(text.match(masked)||[])
    if(candidates.size!==1){failure('店長欄位不明確，請選用原始跨年版');return}
    let html=text.replace(masked,name)
    if(html===text&&!html.includes(name)){failure('店長姓名未能核對，未啟用放映');return}
    html=html.replaceAll('五甲','六甲').replaceAll('五年甲班','六年甲班').replaceAll('83屆','82屆')
    const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; media-src data: blob:; img-src data: blob:; font-src data:; connect-src data: blob:; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><meta name="referrer" content="no-referrer">'
    const hook='<script>('+childBridge.toString()+')()<\/script>'
    // The file never runs in the board's origin or gains access to it, its credentials, or its storage.
    frame=document.createElement('iframe')
    frame.title='六甲限定放映'
    frame.setAttribute('sandbox','allow-scripts')
    frame.setAttribute('allow','autoplay')
    frame.referrerPolicy='no-referrer'
    frame.style.cssText='width:100%;height:100%;border:0;display:block'
    frame.srcdoc='<!doctype html>'+policy+hook+html.replace(/^\s*<!doctype[^>]*>/i,'')
    dialog.append(frame,exit)
    document.body.appendChild(dialog)
    loadingTimer=setTimeout(()=>failure('檔案載入逾時，請重新選擇'),20000)
  }
  picker.onchange=()=>{const f=picker.files[0];picker.value='';choose(f).catch(()=>failure('無法開啟檔案'))}
  window.addEventListener('message',e=>{
    if(!frame||e.source!==frame.contentWindow||e.origin!=='null')return
    if(e.data===MSG+'close'&&playing){cleanup();return}
    if(e.data===MSG+'ready'&&!loaded){
      clearTimeout(loadingTimer)
      loaded=true
      note.textContent='✓ 已就緒　今日店長：'+name+'　15:50 自動播放，請勿重整'
      btn.remove();cancel.textContent='收起';cancel.title='收起提示';cancel.setAttribute('aria-label','收起提示')
      cancel.onclick=()=>bar.remove()
      hideTimer=setTimeout(()=>bar.remove(),11000)
      check()
    }else if(e.data===MSG+'invalid'&&!loaded)failure('找不到影片播放鍵，請確認檔案')
    else if(e.data===MSG+'playing'&&playing){save()}
    else if(e.data===MSG+'ended'&&playing){save();cleanup()}
  },opts)
  function show(){
    if(closed||seen()||Date.now()>=LAST||location.hash!==PREFIX+token){cleanup();return}
    if(document.hidden||Date.now()<AT){claimed=false;check();return}
    playing=true;prior=document.activeElement;bar.remove()
    if(dialog.showModal)dialog.showModal()
    else dialog.setAttribute('open','')
    fade=setTimeout(()=>{exit.style.opacity='.22'},1900)
    endTimer=setTimeout(cleanup,100000)
    frame.contentWindow.postMessage(MSG+'start','*')
  }
  function check(){
    if(closed||claimed)return
    clearTimeout(timer)
    const ms=AT-Date.now()
    if(seen()||Date.now()>=LAST||location.hash!==PREFIX+token){cleanup();return}
    if(ms<=0&&loaded&&!document.hidden){
      claimed=true
      if(!navigator.locks?.request){show();return}
      navigator.locks.request(KEY,{ifAvailable:true},async lock=>{
        if(!lock||closed){cleanup();return}
        const held=new Promise(done=>{release=done})
        show()
        if(playing&&!closed)await held
      }).catch(()=>{if(!closed&&!playing)show();else cleanup()})
      return
    }
    timer=setTimeout(check,ms>0?Math.min(30000,ms):1000)
  }
  for(const type of ['pageshow','storage','hashchange'])window.addEventListener(type,check,opts)
  document.addEventListener('visibilitychange',check,opts)
  check()
}
