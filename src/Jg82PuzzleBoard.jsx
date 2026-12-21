import * as z from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { PuzzleMark } from './Jg82HeaderLinks';

function PuzzleAssignmentHeader({assignment,authMode,isGlobalLoading,handleDeleteAssignment,handleEditSave,setEditingAssignmentId,setEditingAssignmentName,editingAssignmentId,editingAssignmentName}) {
  const canEdit=authMode==='ADMIN'&&!isGlobalLoading;
  const editing=editingAssignmentId===assignment.id;
  const cancel=()=>{setEditingAssignmentId(null);setEditingAssignmentName('')};
  function begin() {
    if(!canEdit||editing)return;
    setEditingAssignmentId(assignment.id);
    setEditingAssignmentName(assignment.assignmentName);
  }
  function finish() {
    if(canEdit&&editingAssignmentName.trim())void handleEditSave(assignment.id,editingAssignmentName);
    cancel();
  }
  return <div className="jg-task-inner" onDoubleClick={begin}>
    {editing?<input type="text" aria-label="作業名稱" autoFocus value={editingAssignmentName} onChange={e=>setEditingAssignmentName(e.target.value)} onBlur={finish} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();else if(e.key==='Escape')cancel()}} />:
      <span>{assignment.assignmentName}</span>}
    {canEdit&&!editing&&<button type="button" className="v16-legacy-x" aria-label={'刪除作業 '+assignment.assignmentName} onClick={e=>handleDeleteAssignment(assignment.id,assignment.assignmentName,e.ctrlKey||e.metaKey)}>×</button>}
  </div>;
}

const JgPuzzle = (() => {
  const h = z.createElement;
  const modeKey = "jg82-puzzle-palette-v17";
  const outlines = ["#91b5da","#83c5a1","#cbbb58","#d7a675","#d99ba8","#bca5d4","#60accb","#77bd86","#d48b9f","#88bbbd","#9ea6d0","#acc290","#c89c97","#baa1c4","#c8b891"];
  const definitions = "<filter id=\"puzzleSoftInset\" x=\"-20%\" y=\"-40%\" width=\"140%\" height=\"180%\" color-interpolation-filters=\"sRGB\"><feGaussianBlur in=\"SourceAlpha\" stdDeviation=\"1.7\" result=\"b\"/><feOffset in=\"b\" dx=\".5\" dy=\"2.8\" result=\"o\"/><feComposite in=\"SourceAlpha\" in2=\"o\" operator=\"out\" result=\"rim\"/><feFlood flood-color=\"#a1adba\" flood-opacity=\".32\"/><feComposite in2=\"rim\" operator=\"in\" result=\"shade\"/><feMerge><feMergeNode in=\"SourceGraphic\"/><feMergeNode in=\"shade\"/></feMerge></filter>\n\n<filter height=\"180%\" id=\"inset\" width=\"140%\" x=\"-20%\" y=\"-40%\"><fegaussianblur in=\"SourceAlpha\" result=\"blur\" stddeviation=\"2.5\"></fegaussianblur><feoffset dx=\"2\" dy=\"3\" in=\"blur\" result=\"offset\"></feoffset><fecomposite in=\"SourceAlpha\" in2=\"offset\" operator=\"out\" result=\"rim\"></fecomposite><feflood flood-color=\"#536276\" flood-opacity=\".48\"></feflood><fecomposite in2=\"rim\" operator=\"in\" result=\"shade\"></fecomposite><femerge><femergenode in=\"SourceGraphic\"></femergenode><femergenode in=\"shade\"></femergenode></femerge></filter>\n<filter id=\"raised\" x=\"-25%\" y=\"-45%\" width=\"150%\" height=\"190%\" color-interpolation-filters=\"sRGB\">\n<feGaussianBlur in=\"SourceAlpha\" stdDeviation=\"1.15\" result=\"blur\"/><feOffset in=\"blur\" dy=\"2.3\" dx=\".5\" result=\"drop\"/><feFlood flood-color=\"#53677c\" flood-opacity=\".20\"/><feComposite in2=\"drop\" operator=\"in\" result=\"shadow\"/>\n<feOffset in=\"SourceAlpha\" dy=\"2.6\" result=\"depth\"/><feFlood flood-color=\"#526575\" flood-opacity=\".22\"/><feComposite in2=\"depth\" operator=\"in\" result=\"lip\"/>\n<feGaussianBlur in=\"SourceAlpha\" stdDeviation=\".65\" result=\"edgeBlur\"/>\n<feOffset in=\"edgeBlur\" dx=\".5\" dy=\"1.45\" result=\"topOff\"/><feComposite in=\"SourceAlpha\" in2=\"topOff\" operator=\"out\" result=\"topRim\"/><feFlood flood-color=\"#ffffff\" flood-opacity=\".58\"/><feComposite in2=\"topRim\" operator=\"in\" result=\"highlight\"/>\n<feOffset in=\"edgeBlur\" dx=\"-.4\" dy=\"-1.9\" result=\"botOff\"/><feComposite in=\"SourceAlpha\" in2=\"botOff\" operator=\"out\" result=\"botRim\"/><feFlood flood-color=\"#536579\" flood-opacity=\".25\"/><feComposite in2=\"botRim\" operator=\"in\" result=\"bottomShade\"/>\n<feMerge><feMergeNode in=\"shadow\"/><feMergeNode in=\"lip\"/><feMergeNode in=\"SourceGraphic\"/><feMergeNode in=\"highlight\"/><feMergeNode in=\"bottomShade\"/></feMerge></filter><linearGradient id=\"matte0\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#cae2fb\"/><stop offset=\".20\" stop-color=\"#c0ddfa\"/><stop offset=\".68\" stop-color=\"#b9d9fa\"/><stop offset=\"1\" stop-color=\"#a9c8e6\"/></linearGradient><linearGradient id=\"matte1\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#c4f5db\"/><stop offset=\".20\" stop-color=\"#b9f3d4\"/><stop offset=\".68\" stop-color=\"#b1f2cf\"/><stop offset=\"1\" stop-color=\"#a2dec1\"/></linearGradient><linearGradient id=\"matte2\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#fff4a7\"/><stop offset=\".20\" stop-color=\"#fff297\"/><stop offset=\".68\" stop-color=\"#fff08b\"/><stop offset=\"1\" stop-color=\"#e6dc86\"/></linearGradient><linearGradient id=\"matte3\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#ffdebb\"/><stop offset=\".20\" stop-color=\"#ffd8af\"/><stop offset=\".68\" stop-color=\"#ffd4a6\"/><stop offset=\"1\" stop-color=\"#e6c39d\"/></linearGradient><linearGradient id=\"matte4\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#ffd6dc\"/><stop offset=\".20\" stop-color=\"#ffced6\"/><stop offset=\".68\" stop-color=\"#ffc9d1\"/><stop offset=\"1\" stop-color=\"#e6bac3\"/></linearGradient><linearGradient id=\"matte5\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#eeddfb\"/><stop offset=\".20\" stop-color=\"#ead6fa\"/><stop offset=\".68\" stop-color=\"#e8d2fa\"/><stop offset=\"1\" stop-color=\"#d2c2e6\"/></linearGradient><linearGradient id=\"matte6\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#a1dff6\"/><stop offset=\".20\" stop-color=\"#8fd9f4\"/><stop offset=\".68\" stop-color=\"#83d5f3\"/><stop offset=\"1\" stop-color=\"#7ac4e0\"/></linearGradient><linearGradient id=\"matte7\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#b7eebe\"/><stop offset=\".20\" stop-color=\"#aaeab2\"/><stop offset=\".68\" stop-color=\"#a0e8a9\"/><stop offset=\"1\" stop-color=\"#94d5a0\"/></linearGradient><linearGradient id=\"matte8\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#fac4cf\"/><stop offset=\".20\" stop-color=\"#f9b9c6\"/><stop offset=\".68\" stop-color=\"#f8b1c0\"/><stop offset=\"1\" stop-color=\"#e0a5b4\"/></linearGradient><linearGradient id=\"matte9\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#baebe6\"/><stop offset=\".20\" stop-color=\"#ace7e2\"/><stop offset=\".68\" stop-color=\"#a5e5df\"/><stop offset=\"1\" stop-color=\"#9bd5d2\"/></linearGradient><linearGradient id=\"matte10\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#d1d4fb\"/><stop offset=\".20\" stop-color=\"#c8cbfa\"/><stop offset=\".68\" stop-color=\"#c3c7fa\"/><stop offset=\"1\" stop-color=\"#b5bbea\"/></linearGradient><linearGradient id=\"matte11\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#e1f2b5\"/><stop offset=\".20\" stop-color=\"#dbefa7\"/><stop offset=\".68\" stop-color=\"#d8ee9f\"/><stop offset=\"1\" stop-color=\"#c7dd9b\"/></linearGradient><linearGradient id=\"matte12\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#ffc9bc\"/><stop offset=\".20\" stop-color=\"#ffbfaf\"/><stop offset=\".68\" stop-color=\"#ffb9a8\"/><stop offset=\"1\" stop-color=\"#e9aea2\"/></linearGradient><linearGradient id=\"matte13\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#f0ceee\"/><stop offset=\".20\" stop-color=\"#edc5eb\"/><stop offset=\".68\" stop-color=\"#ebc0e9\"/><stop offset=\"1\" stop-color=\"#d8b5db\"/></linearGradient><linearGradient id=\"matte14\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#ffe8b6\"/><stop offset=\".20\" stop-color=\"#ffe3a8\"/><stop offset=\".68\" stop-color=\"#ffe1a0\"/><stop offset=\"1\" stop-color=\"#e9d19b\"/></linearGradient><linearGradient id=\"matteEmpty\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#f3f5f8\"/><stop offset=\".30\" stop-color=\"#fff\"/><stop offset=\".8\" stop-color=\"#fff\"/><stop offset=\"1\" stop-color=\"#f6f8fa\"/></linearGradient><filter height=\"125%\" id=\"trayLift\" width=\"120%\" x=\"-10%\" y=\"-10%\"><fedropshadow dx=\"0\" dy=\"4\" flood-color=\"#6b6259\" flood-opacity=\".20\" stddeviation=\"4\"></fedropshadow></filter> <lineargradient id=\"trayMaterial\" x2=\"0\" y2=\"1\"><stop stop-color=\"#ffffff\"></stop><stop offset=\".45\" stop-color=\"#ffffff\"></stop><stop offset=\"1\" stop-color=\"#e3e6eb\"></stop></lineargradient> <lineargradient id=\"ceramicPanel\" x1=\"0\" x2=\"0\" y1=\"0\" y2=\"1\"><stop stop-color=\"#ffffff\"></stop><stop offset=\"1\" stop-color=\"#f0f2f5\"></stop></lineargradient>";
  const defsNode=h("defs",{dangerouslySetInnerHTML:{__html:definitions}});
  const H = 76;
  function useDisplaySettings(db, offline, ready, teacher, notify) {
    const ref = z.useMemo(() => db && ready && !offline
      ? doc(db, "artifacts/class-5a-app/public/data/settings/jg82-puzzle-display")
      : null, [db, offline, ready]);
    const [preferences, setPreferences] = z.useState({});
    const [displayStatus, setDisplayStatus] = z.useState("loading");
    const [savingAppearance, setSavingAppearance] = z.useState(false);
    const appearance = preferences.appearance === "candy" || preferences.appearance === "puzzle"
      ? preferences.appearance : "bears";
    const trialKey = modeKey + "-settings";
    z.useEffect(() => {
      if (ref) {
        return onSnapshot(ref, { includeMetadataChanges:true }, snapshot => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache && !snapshot.exists()) return;
          setPreferences(snapshot.data() ?? {});
          setDisplayStatus(snapshot.metadata.fromCache ? "cached" : "ready");
        }, () => {
          setDisplayStatus("error");
          notify("無法同步班級顯示設定，請確認連線後再試。");
        });
      }
      if (!offline) return;
      function read() {
        try { setPreferences(JSON.parse(localStorage.getItem(trialKey)) ?? {}); }
        catch { setPreferences({}); }
        setDisplayStatus("ready");
      }
      function sync(event) {
        if (event.key === trialKey || event.key === null) read();
      }
      read();
      window.addEventListener("storage", sync);
      return () => window.removeEventListener("storage", sync);
    }, [ref, offline, notify, trialKey]);
    async function save(fields) {
      if (!teacher) throw new Error("只有老師可以儲存拼圖設定。");
      if (offline) {
        const next = { ...preferences, ...fields };
        localStorage.setItem(trialKey, JSON.stringify(next));
        setPreferences(next);
      } else if (ref) {
        await setDoc(ref, fields, { merge:true });
      } else {
        throw new Error("尚未連上班級設定。");
      }
    }
    return {
      appearance,
      displayStatus,
      savingAppearance,
      async setAppearance(value) {
        if (!teacher || displayStatus !== "ready" || savingAppearance || value === appearance) return;
        if (value !== "bears" && value !== "puzzle" && value !== "candy") return;
        setSavingAppearance(true);
        try { await save({ appearance:value }); }
        catch { notify("班級版面未儲存，請確認連線或教師權限後再試。"); }
        finally { setSavingAppearance(false); }
      },
      mono: preferences.mode === "mono",
      tags: Array.isArray(preferences.tags) ? preferences.tags : null,
      async setMono(value) {
        try { await save({ mode:value ? "mono" : "color" }); }
        catch { notify("配色未同步，請稍後再試。"); }
      },
      saveTags: tags => save({ tags }),
    };
  }
  function Switch({mono,select}) {
    return h("div",{className:"jg-palette",role:"group","aria-label":"拼圖配色"},
      ["彩色","單色"].map((label,index)=>{
        const selected = mono === Boolean(index);
        return h("button",{type:"button",key:label,"aria-pressed":selected,"aria-label":label,onClick:()=>select(Boolean(index))},
          label);
      }));
  }

  // Reuse valid colours by identity. Reserve all surviving cells before filling gaps.
  const memory = new Map();
  function makeGrid(day,students,tasks) {
    const rows = students.length, cols = tasks.length;
    const cacheKey = "jg82-v17-pieces-"+day;
    let saved = memory.get(cacheKey);
    if (!saved) {
      try {saved = JSON.parse(localStorage.getItem(cacheKey))} catch {}
    }
    const groups=[0,1,2,3,4,5,0,1,4,1,5,1,3,4,2];
    let seed=2166136261;
    for (const ch of day) seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0;
    function random() {
      seed=(seed+0x6D2B79F5)>>>0;
      let t=seed;
      t=Math.imul(t^(t>>>15),t|1);
      t^=t+Math.imul(t^(t>>>7),t|61);
      return ((t^(t>>>14))>>>0)/4294967296;
    }
    const keys = students.map(id=>tasks.map(task=>JSON.stringify([id,task])));
    const used = Array(15).fill(0);
    const grid = keys.map(row=>row.map(key=>saved?.[key]));
    const neighbors = (r,c)=>[grid[r][c-1],grid[r-1]?.[c],grid[r][c+1],grid[r+1]?.[c]].filter(Number.isInteger);
    for (let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
      const k = grid[r][c];
      if (!Number.isInteger(k) || k<0 || k>=15 || k===grid[r][c-1] || k===grid[r-1]?.[c]) {
        grid[r][c] = undefined;
      } else used[k]++;
    }
    const next = {};
    for (let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
      if (grid[r][c]===undefined) {
        const adjacent=neighbors(r,c);
        let best=Infinity;
        for(let k=0;k<15;k++){
          if(adjacent.includes(k))continue;
          const score=used[k]*4+adjacent.filter(n=>groups[n]===groups[k]).length*2+random();
          if(score<best){best=score;grid[r][c]=k}
        }
        used[grid[r][c]]++;
      }
      next[keys[r][c]]=grid[r][c];
    }
    return {grid,cacheKey,next};
  }
  function useGrid(day,students,tasks) {
    const ids = JSON.stringify([students.map(s=>s.id),tasks.map(a=>a.id)]);
    const result=z.useMemo(()=>makeGrid(day,...JSON.parse(ids)),[day,ids]);
    z.useEffect(()=>{
      const {cacheKey,next}=result;
      memory.set(cacheKey,next);
      try {
        const json=JSON.stringify(next);
        if(localStorage.getItem(cacheKey)!==json)localStorage.setItem(cacheKey,json);
      } catch {}
    },[result]);
    return result.grid;
  }

  function edge(x,y,X,Y,sign){const dx=X-x,dy=Y-y,L=Math.hypot(dx,dy),ux=dx/L,uy=dy/L,nx=uy,ny=-ux;const mid=L/2;const p=(a,b=0)=>`${(x+ux*(mid+a)+nx*b*sign*1.18).toFixed(3)},${(y+uy*(mid+a)+ny*b*sign*1.18).toFixed(3)}`;if(!sign)return `L${X},${Y}`;return `C${p(-L*.36,1.3)} ${p(-L*.25,1.5)} ${p(-15,1)} C${p(-8,0)} ${p(-9,5)} ${p(-14,10)} C${p(-23,24)} ${p(23,24)} ${p(14,10)} C${p(9,5)} ${p(8,0)} ${p(15,1)} C${p(L*.25,1.5)} ${p(L*.36,1.3)} ${X},${Y}`}

  function geometry(width,labels,studentNames,teacher,rows,labelSize) {
    const ctx=document.createElement("canvas").getContext("2d");
    ctx.font=`800 ${labelSize}px "Microsoft JhengHei", sans-serif`;
    const seatWidth=Math.max(58,Math.ceil(ctx.measureText("00").width)+12);
    const nameWidth=Math.max(
      Math.ceil(ctx.measureText("座號／姓名").width)+24,
      ...studentNames.map(name=>Math.ceil(ctx.measureText(name).width)+seatWidth+18)
    );
    const titleWidths=labels.map(title=>Math.ceil(ctx.measureText(title).width));
    const headerPadding=teacher?68:48;
    const minimumWidths=titleWidths.map(titleWidth=>Math.max(130,titleWidth+headerPadding));
    const minimumBoardWidth=64+nameWidth+minimumWidths.reduce((sum,columnWidth)=>sum+columnWidth,0);
    const remainingWidth=Math.max(0,width-minimumBoardWidth);
    const weights=titleWidths.map(titleWidth=>titleWidth+48);
    const totalWeight=weights.reduce((sum,weight)=>sum+weight,0);
    const columns=minimumWidths.map((minimum,i)=>minimum+remainingWidth*(weights[i]/totalWeight));
    const widths=[nameWidth,...columns],xs=[0];
    widths.forEach(n=>xs.push(xs.at(-1)+n));
    const W=xs.at(-1),R=rows+1,C=widths.length,B=R*H;
    function hs(r,c){return (r*7+c*3+r*c)%4<2?1:-1}function vs(r,c){return (r*3+c*7+r*c)%4<2?-1:1}function puzzlePath(r,c){let x=xs[c],X=xs[c+1],y=r*H,Y=y+H;return `M${x},${y}`+edge(x,y,X,y,r>1?hs(r,c):0)+edge(X,y,X,Y,c<C-1?vs(r,c+1):0)+edge(X,Y,x,Y,r<R-1?-hs(r+1,c):0)+edge(x,Y,x,y,c>1?-vs(r,c):0)+'Z'}
    const paths=Array.from({length:rows},(_,r)=>columns.map((_,c)=>puzzlePath(r+1,c+1)));
    return {xs,widths,W,B,paths,seatWidth};
  }
  function Tray({layout}) {
    const {W,B,xs,widths}=layout;
    const panels=[];
    function add(tag,props){
      const {["stroke-width"]:strokeWidth,...others}=props;
      panels.push(h(tag,{...others,strokeWidth,key:panels.length}));
    }
    add('rect',{x:-24,y:-24,width:W+48,height:B+48,rx:30,fill:'url(#trayMaterial)',stroke:'#d8dce1','stroke-width':1.5,filter:'url(#trayLift)'});add('rect',{x:-19,y:-19,width:W+38,height:B+38,rx:25,fill:'none',stroke:'#fff','stroke-width':5});add('rect',{x:-7,y:-7,width:W+14,height:B+14,rx:12,fill:'#eef0f3',stroke:'#d1d6dc','stroke-width':2,filter:'url(#inset)'});add('rect',{x:xs[1],y:H,width:W-xs[1],height:B-H,fill:'#e2e6ea',filter:'url(#inset)'});

    function panel(r,c){
      add("rect",{x:xs[c]+1,y:r*H+1,width:widths[c]-2,height:H-2,rx:7,fill:"url(#ceramicPanel)",stroke:"#e0e4e9"});
    }
    widths.forEach((_,c)=>panel(0,c));
    layout.paths.forEach((_,r)=>panel(r+1,0));
    return h("g",{"aria-hidden":true},...panels);
  }
  const StaticTray=z.memo(Tray);
  const Icon=z.memo(function Icon({cx,cy,state,busy,overTarget}) {
    const path=state===0?"M-11,-11 l22,22 M11,-11 l-22,22":state===1?"M0,-9 V0 h8":"M-15,0 l10,10 l21,-23";
    return h("g",{transform:"translate("+cx+" "+cy+")",pointerEvents:"none","aria-hidden":true},
      overTarget&&!busy&&h("circle",{r:19,fill:"none",stroke:"#08783e",strokeWidth:3.2}),
      busy?h("circle",{className:"jg-busy",r:13,fill:"none",stroke:"#685392",strokeWidth:4,strokeDasharray:"53 29"}):
      ["#fff",["#df263b","#D99A00","#08783e"][state]].map((stroke,i)=>
        h("g",{key:stroke,transform:overTarget?"scale(.66)":undefined,fill:"none",stroke,strokeWidth:i?5:9,strokeLinecap:"round",strokeLinejoin:"round"},
          state===1&&h("circle",{r:15}),h("path",{d:path}))));
  });
  function Board({day,students,tasks,focus,setFocus,history,byName,pending,disabled,toggle,mono,header}) {
    const teacher=header.authMode==="ADMIN";
    const viewport=z.useRef(null);
    const [{width,labelSize},setViewportMetrics]=z.useState({width:0,labelSize:30});
    z.useLayoutEffect(()=>{
      const element=viewport.current;
      const update=()=>{
        const width=element.clientWidth;
        const labelSize=Number.parseFloat(getComputedStyle(element).fontSize);
        setViewportMetrics(current=>current.width===width&&current.labelSize===labelSize
          ? current : {width,labelSize});
      };
      update();
      const observer=new ResizeObserver(update);
      observer.observe(element);
      return ()=>observer.disconnect();
    },[]);
    const grid=useGrid(day,students,tasks);
    const names=students.map(s=>s.name[0]+"O"+s.name.slice(2));
    const visible=students.map((student,index)=>({student,index})).filter(({student})=>!focus||student.id===focus);
    const labels=JSON.stringify([tasks.map(task=>task.assignmentName),names]);
    const layout=z.useMemo(()=>geometry(width,...JSON.parse(labels),teacher,visible.length,labelSize),[labels,width,teacher,visible.length,labelSize]);
    const {xs,W,B,widths,paths,seatWidth}=layout;
    const empty=[],raised=[],icons=[],targets=[];
    const panelStyle=(r,c)=>({top:32+r*H,left:32+xs[c],width:widths[c],height:H});
    // Track the original ID throughout the gesture. Only a drop can change order.
    const gesture=z.useRef(null);
    function clearDrag(){
      const g=gesture.current;
      if(!g)return;
      gesture.current=null;
      cancelAnimationFrame(g.raf);
      g.node.classList.remove('jg-picked');
      g.dest?.removeAttribute('data-placement');
      if(g.capture.hasPointerCapture(g.pid))g.capture.releasePointerCapture(g.pid);
    }
    z.useEffect(()=>{
      const esc=e=>{if(e.key==='Escape')clearDrag()};
      window.addEventListener('keydown',esc);
      window.addEventListener('blur',clearDrag);
      return ()=>{window.removeEventListener('keydown',esc);window.removeEventListener('blur',clearDrag);clearDrag()};
    },[day,teacher,disabled,labels,width]);
    function start(e,task,index) {
      if(!teacher||disabled||!e.isPrimary||e.button!==0||tasks.length<2||
         header.editingAssignmentId===task.id||e.target.closest('button,input'))return;
      clearDrag();
      e.target.setPointerCapture(e.pointerId);
      gesture.current={pid:e.pointerId,node:e.currentTarget,capture:e.target,id:task.id,index,
        startX:e.clientX,x:e.clientX,y:e.clientY,active:false,raf:0};
    }
    function locate(g) {
      const view=viewport.current,rect=view.getBoundingClientRect();
      const x=g.x-rect.left+view.scrollLeft-32;
      const box=g.node.getBoundingClientRect();
      const onRow=g.y>=box.top-42&&g.y<=box.bottom+54&&g.x>=rect.left-12&&g.x<=rect.right+12;
      const col=onRow?tasks.findIndex((_,i)=>x>=xs[i+1]&&x<xs[i+2]):-1;
      if(col!==g.col){
        g.dest?.removeAttribute('data-placement');
        g.dest=null;
        g.col=col;
        if(col>=0&&col!==g.index){
          g.dest=view.querySelector('[data-jg-col="'+col+'"]');
          g.dest.dataset.placement=col>g.index?'after':'before';
        }
      }
      const dx=g.x>rect.right-42?14:g.x<rect.left+42?-14:0;
      if(onRow&&dx&&!g.raf&&view.scrollWidth>view.clientWidth){
        g.raf=requestAnimationFrame(()=>{
          g.raf=0;
          if(gesture.current!==g)return;
          const before=view.scrollLeft;
          view.scrollLeft+=dx;
          if(before!==view.scrollLeft)locate(g);
        });
      }
    }
    function move(e) {
      const g=gesture.current;
      if(!g||e.pointerId!==g.pid)return;
      g.x=e.clientX;g.y=e.clientY;
      if(!g.active){
        if(Math.abs(g.x-g.startX)<6)return;
        g.active=true;
        g.node.classList.add('jg-picked');
      }
      locate(g);
    }
    function finish(e) {
      const g=gesture.current;
      if(!g||e.pointerId!==g.pid)return;
      move(e);
      const target=g.active&&g.dest&&tasks[g.col];
      clearDrag();
      if(target&&target.id!==g.id&&teacher&&!disabled)header.handleMoveAssignment(g.id,target.id);
    }
    const headers=tasks.map((task,j)=>h("div",{className:"jg-task",style:panelStyle(0,j+1),key:task.id,"data-jg-col":j,
      onPointerDown:event=>start(event,task,j),onPointerMove:move,onPointerUp:finish,
      onPointerCancel:clearDrag,onLostPointerCapture:event=>{if(gesture.current?.pid===event.pointerId)clearDrag()}},
      h(PuzzleAssignmentHeader,{...header,assignment:task})));
    const people=visible.map(({student,index},row)=>{
      const id=student.id,name=names[index];
      return h("div",{className:"jg-person",style:panelStyle(row+1,0),key:id},
        h("button",{type:"button",title:"點擊查看學習歷程","aria-label":id+" 號學習歷程",onClick:()=>history(student)},String(id).padStart(2,"0")),
        h("button",{type:"button",title:focus?"顯示全部學生":"只顯示此學生","aria-pressed":focus===id,onClick:()=>setFocus(focus===id?null:id)},name));
    });
    visible.forEach(({student,index},row)=>tasks.forEach((task,j)=>{
      const key=student.id+"-"+task.id;
      const saving=pending[key];
      const status=saving?.nextStatus??byName[task.assignmentName]?.submissionStatus[student.id]??true;
      const state=status===true?2:status==="late"?1:0;
      const overTarget=status===true&&byName[task.assignmentName]?.deadlineMissed?.[student.id]===true;
      const k=mono?1:grid[index][j];
      const d=paths[row][j];
      (state?raised:empty).push(h("path",{key,d,fill:state?"url(#matte"+k+")":"url(#matteEmpty)",
        stroke:state?outlines[k]:"#dce1e6",strokeOpacity:state?.86:.72,strokeWidth:state?1.35:.9,strokeLinejoin:"round",
        filter:state?"url(#raised)":"url(#puzzleSoftInset)"}));
      icons.push(h(Icon,{key,cx:(xs[j+1]+xs[j+2])/2,cy:(row+1.5)*H,state,overTarget,busy:Boolean(saving&&saving.nextStatus===undefined)}));
      const locked=disabled||Boolean(saving);
      const activate=()=>{if(!locked)toggle(task,student.id,status)};
      targets.push(h("path",{key,d,role:"button",tabIndex:locked?-1:0,className:"jg-piece",fill:"transparent",
        "aria-label":student.id+" 號 "+task.assignmentName+" "+(overTarget?"超過指定時間完成，仍算準時":["未完成","遲交","準時完成"][state]),
        "aria-disabled":locked,"aria-busy":Boolean(saving),
        onPointerDown:event=>{event.preventDefault();event.currentTarget.blur()},onClick:activate,onKeyDown:event=>{
          if(event.key==="Enter"||event.key===" "){event.preventDefault();if(!event.repeat)activate()}
        }}));
    }));
    return h("div",{className:"jg-puzzle-scroll",ref:viewport},
      h("div",{className:"jg-puzzle-frame",style:{width:W+64,height:B+64,"--jg-seat-width":seatWidth+"px"}},
        h("svg",{className:"jg-board",width:W+64,height:B+64,viewBox:"-32 -32 "+(W+64)+" "+(B+64),role:"group","aria-label":"作業拼圖"},
          defsNode,
          h(StaticTray,{layout}),h("g",{pointerEvents:"none","aria-hidden":true},empty,raised),
          h("g",{pointerEvents:"none"},icons),h("g",null,targets)),
        h("div",{className:"jg-corner",style:panelStyle(0,0)},"座號／姓名"),headers,people));
  }
  function AppearanceSwitch({appearance,select,disabled}) {
    return h("div",{className:"jg82-appearance-switch",role:"group","aria-label":"網站樣式"},
      h("button",{type:"button",disabled,"data-layout":"bears",title:"雙熊版","aria-label":"雙熊版","aria-pressed":appearance==="bears",onClick:()=>select("bears")},
        h("span",{"aria-hidden":true},"🐼🐻‍❄️")),
      h("button",{type:"button",disabled,"data-layout":"puzzle",title:"拼圖版","aria-label":"拼圖版","aria-pressed":appearance==="puzzle",onClick:()=>select("puzzle")},
        h(PuzzleMark)),
      h("button",{type:"button",disabled,"data-layout":"candy",title:"糖果版","aria-label":"糖果版","aria-pressed":appearance==="candy",onClick:()=>select("candy")},
        h("span",{"aria-hidden":true},"🍬")));
  }
  return {Board,Switch,useDisplaySettings,AppearanceSwitch};
})();


export default JgPuzzle;
