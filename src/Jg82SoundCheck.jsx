import {useEffect,useRef,useState} from 'react';
import {Volume2} from 'lucide-react';
import {closingWindow,CLOSING_AT} from './jg82Closing2026.js';

// Local, one-day audio check. Nothing is saved and the event video is never
// loaded by this control. "ok" means audio playback completed on this tab.
export default function Jg82SoundCheck({enabled}) {
  const [visible,setVisible]=useState(false);
  const [status,setStatus]=useState('idle');
  const audioRef=useRef(null);
  const timerRef=useRef(null);
  function stop() {
    clearTimeout(timerRef.current);
    const audio=audioRef.current;
    audioRef.current=null;
    if(audio){
      audio.onended=audio.onerror=null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
  }
  useEffect(()=>{
    let timer;
    function check(){
      clearTimeout(timer);
      const show=enabled&&closingWindow(Date.now())==='waiting';
      setVisible(show);
      if(show){
        timer=setTimeout(check,Math.max(20,Math.min(15000,CLOSING_AT-Date.now())));
      } else {
        stop();
        setStatus('idle');
      }
    }
    check();
    document.addEventListener('visibilitychange',check);
    window.addEventListener('pageshow',check);
    return ()=>{
      clearTimeout(timer);
      stop();
      setStatus('idle');
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('pageshow',check);
    };
  },[enabled]);
  function test(){
    if(!enabled||closingWindow(Date.now())!=='waiting'||audioRef.current)return;
    const audio=new Audio('/jg82-sound-check.wav');
    audioRef.current=audio;
    audio.volume=.65;
    audio.muted=false;
    setStatus('testing');
    function finish(result){
      if(audioRef.current!==audio)return;
      stop();
      setStatus(result);
    }
    audio.onended=()=>finish('ok');
    audio.onerror=()=>finish('error');
    timerRef.current=setTimeout(()=>finish('error'),6000);
    // Invoke play directly from the click, not from an effect or timer.
    try{audio.play().catch(()=>finish('error'));}catch{finish('error');}
  }
  if(!enabled||!visible)return null;
  const label=status==='ok'?'聲音測試完成，若未聽見請檢查音量':status==='testing'?'正在測試聲音':status==='error'?'聲音測試未完成，點此重試':'測試聲音';
  return <button type="button" className="jg82-sound-check" data-status={status}
    title={label} aria-label={label} disabled={status==='testing'} onClick={test}><Volume2 aria-hidden="true"/></button>;
}
