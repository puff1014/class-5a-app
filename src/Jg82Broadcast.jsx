import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './jg82-broadcast.css';

const WIDTH = 1600;
const HEIGHT = 900;
const THEMES = [
  ['白底', '#ffffff', '#263449'],
  ['黃底', '#facc15', '#302000'],
  ['紅底', '#e11d48', '#ffffff'],
  ['綠底', '#059669', '#ffffff'],
  ['藍底', '#2563eb', '#ffffff'],
  ['深色底', '#111827', '#facc15'],
];
const FONTS = [
  ['微軟正黑體', '"Microsoft JhengHei", "Noto Sans TC", sans-serif'],
  ['標楷體', '"DFKai-SB", "BiauKai", "LXGW WenKai TC", serif'],
  ['新細明體', 'PMingLiU, "Noto Serif TC", serif'],
  ['思源黑體', '"Noto Sans TC", sans-serif'],
  ['思源宋體', '"Noto Serif TC", serif'],
  ['粉圓體', '"Huninn", "Noto Sans TC", sans-serif'],
];

function broadcastFont(face) {
  const firstFamily = face.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  const primary = firstFamily === 'jf open huninn' ? 'huninn' : firstFamily;
  return FONTS.find(([, family]) => primary === family.split(',')[0].replace(/["']/g, '').trim().toLowerCase())?.[1];
}
const COLORS = [
  ['紅', '#ef4444'], ['橙', '#f97316'], ['黃', '#ffdf00'], ['綠', '#22c55e'],
  ['藍', '#3b82f6'], ['靛', '#6366f1'], ['紫', '#a855f7'], ['黑', '#111827'],
  ['灰', '#6b7280'], ['白', '#ffffff'],
];
const PREFS_KEY = 'jg82-puzzle-broadcast-prefs';
const HEX = /^#[0-9a-f]{6}$/i;

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY)) ?? {};
  } catch {
    return {};
  }
}

function validIndex(value, items) {
  return Number.isInteger(value) && items[value] ? value : 0;
}

function fontSize(value) {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : 80;
}

// Copy only supported formatting into a new DOM tree. Never render stored markup directly.
function safeMarkup(html) {
  const source = document.createElement('template');
  source.innerHTML = typeof html === 'string' ? html : '';
  const result = document.createElement('div');
  const tags = ['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'DIV', 'P', 'SPAN', 'FONT'];
  const discard = ['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE', 'SVG', 'MATH'];
  function copy(node, parent) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(node.textContent));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || discard.includes(node.tagName)) return;
    const tag = node.tagName;
    const element = tags.includes(tag) ? document.createElement(tag === 'FONT' ? 'span' : tag) : parent;
    if (element !== parent) {
      const color = node.style.color || node.getAttribute('color');
      const align = node.style.textAlign || node.getAttribute('align');
      if (color && (/^#[0-9a-f]{3,8}$/i.test(color) || /^rgba?\([\d., %]+\)$/.test(color))) {
        element.style.color = color;
      }
      if (['left', 'center', 'right'].includes(align)) element.style.textAlign = align;
      const size = Number.parseInt(node.style.fontSize, 10);
      if (/^\d+px$/.test(node.style.fontSize) && size > 0) element.style.fontSize = node.style.fontSize;
      const face = node.style.fontFamily || node.getAttribute('face') || '';
      const knownFont = broadcastFont(face);
      if (knownFont) element.style.fontFamily = knownFont;
      if (node.style.fontWeight === 'bold') element.style.fontWeight = 'bold';
      if (node.style.fontStyle === 'italic') element.style.fontStyle = 'italic';
      if (node.style.textDecorationLine === 'underline') element.style.textDecorationLine = 'underline';
      parent.append(element);
    }
    node.childNodes.forEach(child => copy(child, element));
  }
  source.content.childNodes.forEach(node => copy(node, result));
  return result.innerHTML;
}


function Stage({theme,font,size,children,acknowledge}){
 const stage=useRef(null),[scale,setScale]=useState(0);
 useLayoutEffect(()=>{
  const node=stage.current,fit=()=>setScale(Math.min(node.clientWidth/WIDTH,node.clientHeight/HEIGHT));
  fit(); const observer=new ResizeObserver(fit);observer.observe(node);return()=>observer.disconnect();
 },[]);
 const [,background,color]=THEMES[validIndex(theme,THEMES)];
 return h("div",{className:"jg82-bc-stage",ref:stage},
  h("div",{className:"jg82-bc-canvas",style:{background,color,fontSize:fontSize(size),fontFamily:FONTS[validIndex(font,FONTS)][1],transform:"translate(-50%, -50%) scale("+scale+")"}},
   children,acknowledge?h("button",{className:"jg82-bc-ack",onClick:acknowledge},"我知道了"):h("span",{className:"jg82-bc-ack","aria-hidden":true},"我知道了")));
}
export function Jg82BroadcastNotice({broadcast,onDismiss}){
 const {theme,font,size,html}=broadcast.richMessage,content=safeMarkup(html);
 return h("div",{className:"jg82-bc-overlay jg82-bc-notice print:hidden",role:"dialog","aria-modal":true,"aria-label":"全班廣播"},
  h(Stage,{theme,font,size,acknowledge:onDismiss},
   content?h("div",{className:"jg82-bc-content",dangerouslySetInnerHTML:{__html:content}}):h("div",{className:"jg82-bc-content"},broadcast.message)));
}
export function Jg82BroadcastEditor({ draft, onDraft, onPublish, onRecall, onClose }) {
  const [preferences] = useState(readPreferences);
  const [theme, setTheme] = useState(validIndex(preferences.theme, THEMES));
  const [font, setFont] = useState(validIndex(preferences.font, FONTS));
  const [formattingSelection, setFormattingSelection] = useState(false);
  const [size, setSize] = useState(fontSize(preferences.size));
  const [selectionSize, setSelectionSize] = useState(null);
  const [sizeInput, setSizeInput] = useState(null);
  const [color, setColor] = useState(HEX.test(preferences.color) ? preferences.color : '#111827');
  const [recent, setRecent] = useState(Array.isArray(preferences.recent)
    ? preferences.recent.filter(value => HEX.test(value)).slice(0, 8) : []);
  const [showRecent, setShowRecent] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [html, setHtml] = useState(() => safeMarkup(draft));
  const [message, setMessage] = useState('');
  const [overflow, setOverflow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editor = useRef(null);
  const preview = useRef(null);
  const selection = useRef(null);
  const dialog = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, font, size, color, recent }));
    } catch {
      // The editor also works with storage disabled.
    }
  }, [theme, font, size, color, recent]);

  function rememberSelection() {
    const current = window.getSelection();
    if (current?.rangeCount && editor.current?.contains(current.getRangeAt(0).commonAncestorContainer)) {
      selection.current = current.getRangeAt(0).cloneRange();
      setFormattingSelection(!selection.current.collapsed);
      setSelectionSize(selection.current.collapsed ? null : rangeFontSize(selection.current));
    }
  }

  useEffect(() => {
    dialog.current.focus();
    editor.current.innerHTML = html;
    setMessage(editor.current.innerText.trim());
    document.addEventListener('selectionchange', rememberSelection);
    return () => document.removeEventListener('selectionchange', rememberSelection);
  }, []);

  useLayoutEffect(() => {
    const node = preview.current;
    const measure = () => setOverflow(node.scrollHeight > node.clientHeight + 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    document.fonts?.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
    };
  }, [html, font, size]);

  function sync() {
    const content = safeMarkup(editor.current.innerHTML);
    setHtml(content);
    setMessage(editor.current.innerText.trim());
    onDraft(content);
    rememberSelection();
  }

  function command(name, value = null, selectedSize) {
    const node = editor.current;
    node.focus();
    if (selection.current && node.contains(selection.current.commonAncestorContainer)) {
      const current = window.getSelection();
      current.removeAllRanges();
      current.addRange(selection.current);
    }
    document.execCommand(name, false, value);
    if (name === 'fontName') {
      node.querySelectorAll('font[face], span[style]').forEach(element => {
        const family = broadcastFont(element.style.fontFamily || element.getAttribute('face') || '');
        if (family) element.style.fontFamily = family;
      });
    }
    if (name === 'fontSize') {
      node.querySelectorAll('font[size="7"]').forEach(element => {
        element.removeAttribute('size');
        element.style.fontSize = selectedSize + 'px';
      });
    }
    sync();
  }

  function rangeFontSize(range) {
    const start = range.startContainer;
    const element = start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement;
    return fontSize(Number.parseFloat(getComputedStyle(element).fontSize));
  }

  function applySize(value) {
    if (!Number.isFinite(value) || value < 1) return;
    const range = selection.current;
    if (range && !range.collapsed && editor.current.contains(range.commonAncestorContainer)) {
      command('fontSize', '7', fontSize(value));
      setSelectionSize(fontSize(value));
    } else {
      setSize(fontSize(value));
    }
  }

  function commitSize(input) {
    if (sizeInput === null) return;
    setSizeInput(null);
    if (input.trim()) applySize(Number(input));
  }

  function changeSize(change) {
    applySize(Math.max(1, (selectionSize ?? size) + change));
  }

  function changeFont(index) {
    const range = selection.current;
    if (range && !range.collapsed && editor.current.contains(range.commonAncestorContainer)) {
      command('fontName', FONTS[index][1].split(',')[0].replace(/"/g, ''));
      return;
    }
    editor.current.querySelectorAll('font[face], span[style]').forEach(element => {
      element.removeAttribute('face');
      element.style.removeProperty('font-family');
    });
    setFont(index);
    sync();
  }

  function applyColor(value) {
    if (!HEX.test(value)) return;
    command('foreColor', value);
    setColor(value);
    setRecent(colors => [value, ...colors.filter(item => item !== value)].slice(0, 8));
  }

  async function submit(recall) {
    if (busy || (!recall && (!message || overflow))) return;
    setBusy(true);
    setError('');
    try {
      if (recall) {
        await onRecall();
        editor.current.textContent = "";
        selection.current = null;
        setFormattingSelection(false);
        setSelectionSize(null);
        setSizeInput(null);
        setExpanded(false);
        setHtml('');
        setMessage('');
        onDraft('');
      } else {
        await onPublish(message, { version: 1, html, font, size, theme });
        onClose();
      }
    } catch {
      setError(recall ? '無法收回廣播，請再試一次。' : '無法發布廣播，請再試一次。');
    } finally {
      setBusy(false);
    }
  }


  const button=(label,fn,props={})=>h("button",{type:"button",onClick:fn,...props},label);
  const swatch=(value,key,label,action)=>h("button",{type:"button",className:"jg82-bc-swatch",key,"aria-label":label,title:label,style:{backgroundColor:value},onClick:action});
  return h("div",{className:"jg82-bc-overlay print:hidden"},
   h("section",{className:"jg82-bc-dialog",ref:dialog,tabIndex:-1,role:"dialog","aria-modal":true,"aria-labelledby":"jg82-bc-title",onKeyDown:e=>{if(e.key==="Escape"&&!busy)onClose()}},
    h("div",{className:"jg82-bc-top"},
     h("h2",{id:"jg82-bc-title"},h("span",{"aria-hidden":true},"📣")," 全域廣播控制台"),
     h("div",{className:"jg82-bc-controls"},
      THEMES.map(([label,bg,fg],index)=>button("A",()=>setTheme(index),{key:label,className:"jg82-bc-theme","aria-label":label,"aria-pressed":index===theme,style:{background:bg,color:fg}})),
      button("發布廣播",()=>submit(false),{className:"jg82-bc-publish",disabled:busy||!message||overflow}),
      button("收回並清除",()=>submit(true),{className:"jg82-bc-recall",disabled:busy}),
      button("×",onClose,{"aria-label":"關閉廣播",disabled:busy}))),
    !expanded&&h("div",{className:"jg82-bc-toolbar",role:"toolbar","aria-label":"廣播文字格式",onMouseDown:e=>{if(e.target.closest("button"))e.preventDefault()}},
     h("select",{"aria-label":"字型",value:formattingSelection?"":font,onChange:e=>changeFont(Number(e.target.value))},
      h("option",{value:"",disabled:true,hidden:true},"套用選取文字"),FONTS.map(([label],index)=>h("option",{key:label,value:index},label))),
     button("−",()=>changeSize(-10),{"aria-label":"縮小字級"}),
     h("input",{className:"jg82-bc-size","aria-label":"字級",type:"number",min:1,step:1,inputMode:"numeric",value:sizeInput??selectionSize??size,onChange:e=>setSizeInput(e.target.value),onBlur:e=>commitSize(e.currentTarget.value),onKeyDown:e=>{if(e.key==="Enter"){e.preventDefault();commitSize(e.currentTarget.value)}}}),
     button("＋",()=>changeSize(10),{"aria-label":"放大字級"}),
     button(h("b",null,"B"),()=>command("bold"),{"aria-label":"粗體"}),
     button(h("i",null,"I"),()=>command("italic"),{"aria-label":"斜體"}),
     button(h("u",null,"U"),()=>command("underline"),{"aria-label":"底線"}),
     h("div",{className:"jg82-bc-swatches"},COLORS.map(([label,value])=>swatch(value,value,label+"色",()=>applyColor(value)))),
     h("input",{"aria-label":"自訂顏色",type:"color",value:color,onChange:e=>applyColor(e.target.value)}),
     h("div",{className:"jg82-bc-recent"},button("最近用色",()=>setShowRecent(open=>!open),{"aria-expanded":showRecent}),
      showRecent&&h("div",{className:"jg82-bc-recent-panel"},recent.length?recent.map(value=>swatch(value,value,value,()=>{applyColor(value);setShowRecent(false)})):h("span",null,"尚無最近用色"))),
     button("預設色",()=>command("foreColor",THEMES[theme][2])),
     button("靠左",()=>command("justifyLeft")),button("置中",()=>command("justifyCenter")),button("靠右",()=>command("justifyRight")),button("清除格式",()=>command("removeFormat"))),
    h("div",{className:expanded?"jg82-bc-columns expanded":"jg82-bc-columns"},
     h("div",{className:"jg82-bc-panel jg82-bc-edit"},h("div",{className:"jg82-bc-label"},"廣播文字編輯"),h(Stage,{theme,font,size},
      h("div",{ref:editor,className:"jg82-bc-content",role:"textbox","aria-label":"廣播文字編輯","aria-multiline":true,contentEditable:true,onInput:sync,"data-placeholder":"請輸入要廣播給全班的任務或提醒…",onPaste:e=>{e.preventDefault();command("insertText",e.clipboardData.getData("text/plain"))},onDrop:e=>e.preventDefault()}))),
     h("div",{className:"jg82-bc-panel jg82-bc-preview"},h("div",{className:"jg82-bc-label"},"學生端即時預覽",button(expanded?"返回編輯":"放大預覽",()=>setExpanded(value=>!value),{"aria-expanded":expanded})),h(Stage,{theme,font,size},
      h("div",{ref:preview,className:"jg82-bc-content",dangerouslySetInnerHTML:{__html:html}})))),
    h("div",{role:"status",className:overflow||error?"jg82-bc-status bad":"jg82-bc-status"},error||(overflow?"內容超出單一畫面，請減少文字或調整字級":message?"目前內容可完整顯示於單一畫面":"請輸入廣播內容"))));
}

const LEGACY_THEMES = [
  ['bg-white', 'text-slate-800'],
  ['bg-amber-400', 'text-slate-900'],
  ['bg-rose-600', 'text-white'],
  ['bg-emerald-500', 'text-white'],
  ['bg-blue-600', 'text-white'],
  ['bg-slate-900', 'text-yellow-400'],
];

export function legacyBroadcastSettings({ theme, font, size }) {
  const [bgColor, textColor] = LEGACY_THEMES[validIndex(theme, LEGACY_THEMES)];
  return { bgColor, textColor, fontSize: size, biauKai: font === 1, textAlign: 'text-center' };
}
