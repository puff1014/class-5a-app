import { ArrowUpRight } from 'lucide-react';
import './jg82-bank-entry.css';

export const JG82_BANK_URL = 'https://class-5a-app.vercel.app/jg82-bank/';

export function BankMark() {
  return (
    <svg className="jg82-bank-entry-mark" viewBox="0 0 24 24" fill="none"
         strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10h18L12 4 3 10Z" fill="#eac470" stroke="#966422" />
      <path d="M5 13v5m5-5v5m4-5v5m5-5v5" stroke="#268478" strokeWidth="2.45" />
      <path d="M3 21h18" stroke="#3984a2" strokeWidth="2" />
      <circle cx="12" cy="7.9" r=".9" fill="#fff4cd" />
    </svg>
  );
}

export default function Jg82BankEntry() {
  return (
    <a className="jg82-bank-entry" href={JG82_BANK_URL}
       target="_blank" rel="noopener noreferrer" title="另開分頁">
      <BankMark />
      <span>知識銀行</span>
      <ArrowUpRight className="jg82-bank-entry-arrow" aria-hidden="true" />
    </a>
  );
}
