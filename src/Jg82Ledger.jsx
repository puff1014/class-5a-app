import {useState} from 'react';
import * as T from 'react/jsx-runtime';
import {Eraser as GG, X as py} from 'lucide-react';

export default function Jg82Ledger({sortedStudents,bankData:t,selectedSemester:l,authMode:i,
                                   close:e,setBalance:h,exchange:m,reset:p,resetClass:v,extraActions}) {
  const [order] = useState(() => sortedStudents.map(student => student.id));
  const listedStudents = new Map(sortedStudents.map(student => [student.id, student]));
  const f = order.map(id => listedStudents.get(id)).filter(Boolean)
    .concat(sortedStudents.filter(student => !order.includes(student.id)));
const currencies=[
  {key:"gold",label:"金幣"},{key:"silver",label:"銀幣"},{key:"bronze",label:"銅幣"}
];
const exchangeOptions=[
  {code:"B2S",from:"bronze",to:"silver",label:"100 銅幣換 1 銀幣"},
  {code:"S2G",from:"silver",to:"gold",label:"10 銀幣換 1 金幣"},
];
return T.jsx("div",{className:"v16-ledger-backdrop",children:T.jsxs("section",{
  className:"v16-ledger",role:"dialog","aria-modal":true,"aria-label":"訂正存簿",
  onKeyDown:event=>{if(event.key==="Escape")e()},
  children:[
    T.jsxs("header",{className:"v16-ledger-header",children:[
      T.jsxs("div",{children:[
        T.jsx("h2",{children:"訂正存簿"}),
        T.jsx("p",{children:"重新開啟後更新排名"}),
      ]}),
      extraActions,
      T.jsx("button",{type:"button",autoFocus:true,onClick:e,"aria-label":"關閉訂正存簿",children:T.jsx(py,{"aria-hidden":true})}),
    ]}),
    T.jsx("div",{className:"v16-ledger-scroll",tabIndex:0,"aria-label":"訂正存簿表格",children:T.jsxs("table",{children:[
      T.jsxs("colgroup",{children:[
        T.jsx("col",{className:"v16-ledger-seat"}),T.jsx("col",{}),
        ...currencies.map(currency=>T.jsx("col",{className:"v16-ledger-money"},currency.key)),
        T.jsx("col",{className:"v16-ledger-tools"}),
        i==="ADMIN"&&T.jsx("col",{className:"v16-ledger-reset-col"}),
      ]}),
      T.jsx("thead",{children:T.jsxs("tr",{children:[
        T.jsx("th",{scope:"col",children:"座號"}),
        T.jsx("th",{scope:"col",className:"v16-ledger-name",children:"姓名"}),
        ...currencies.map(currency=>T.jsx("th",{scope:"col",className:"v16-ledger-"+currency.key,children:currency.label},currency.key)),
        T.jsx("th",{scope:"col",children:"兌換"}),
        i==="ADMIN"&&T.jsx("th",{scope:"col",children:"歸零"}),
      ]})}),
      T.jsx("tbody",{children:f.map(student=>{
        const balance=t[student.id]||{};
        const name=student.name[0]+"O"+student.name.slice(2);
        return T.jsxs("tr",{children:[
          T.jsx("td",{children:student.id}),
          T.jsx("th",{scope:"row",className:"v16-ledger-name",children:T.jsxs("span",{className:"v16-ledger-student",children:[
            T.jsx("span",{children:name}),
            balance.claimedSemesters?.[l||"default"]&&T.jsx("span",{
              className:"v16-ledger-star",role:"img","aria-label":"本學期已領過清空獎",
              children:T.jsx("span",{"aria-hidden":true,children:"★"}),
            }),
          ]})}),
          ...currencies.map(currency=>T.jsx("td",{className:"v16-ledger-"+currency.key,children:T.jsx("input",{
            type:"number",inputMode:"numeric",value:balance[currency.key]||0,
            onChange:event=>h(student.id,currency.key,event.target.value),
            disabled:i!=="ADMIN","aria-label":name+" "+currency.label,
          })},currency.key)),
          T.jsx("td",{children:T.jsx("div",{className:"v16-ledger-actions",children:exchangeOptions.map(option=>T.jsx("button",{
            type:"button",className:"v16-ledger-exchange",onClick:()=>m(student.id,option.code),
            title:option.label,"aria-label":name+" "+option.label,
            children:T.jsxs("span",{className:"v16-exchange-icon","aria-hidden":true,children:[
              T.jsx("span",{className:"v16-exchange-coin v16-ledger-"+option.from}),
              T.jsx("span",{className:"v16-exchange-coin v16-ledger-"+option.to}),
            ]}),
          },option.code))})}),
          i==="ADMIN"&&T.jsx("td",{children:T.jsx("button",{type:"button",className:"v16-ledger-reset",onClick:()=>p(student.id),title:"單人歸零","aria-label":name+" 歸零",children:T.jsx(GG,{"aria-hidden":true})})}),
        ]},student.id);
      })}),
    ]})}),
    i==="ADMIN"&&T.jsx("footer",{className:"v16-ledger-footer",children:T.jsx("button",{type:"button",onClick:v,children:"期末全班歸零"})}),
  ],
})})}
