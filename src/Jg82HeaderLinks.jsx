import { Lock } from 'lucide-react';
import { BankMark, JG82_BANK_URL } from './Jg82BankEntry';

export function PuzzleMark() {
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <path d="M2 2H29V12C16 5 16 25 29 19V29H19C25 16 5 16 12 29H2Z" fill="#a18be9" />
      <path d="M31 2H58V29H48C55 16 35 16 41 29H31V19C18 25 18 5 31 12Z" fill="#68c7ae" />
      <path d="M2 31H12C5 18 25 18 19 31H29V41C16 35 16 55 29 48V58H2Z" fill="#f4c567" />
      <path d="M31 31H41C35 18 55 18 48 31H58V58H31V48C18 55 18 35 31 41Z" fill="#ed92ae" />
    </svg>
  );
}

function SailMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path fill="#237489" d="M16 2h1v22h-1z" />
      <path fill="#fac15b" d="M18 4v17h10z" />
      <path fill="#fff" stroke="#79b6ca" d="M14 7 4 21h10z" />
      <path fill="#338ba2" d="m2 23 28-1-5 6H8z" />
      <path d="M2 29q4-2 7 0t7 0 7 0 7 0" fill="none" stroke="#4aa8b4" strokeWidth="1.8" />
    </svg>
  );
}

function FootprintsMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <g fill="#e59527" transform="rotate(-12 9 13)">
        <path d="M3 10a6 7 0 1 1 12 0c0 3-1 5-2 7H5c-1-2-2-4-2-7Zm3 9h6l-.5 4c-.3 2-4.7 2-5 0Z" />
        <path d="M4 8h10M4 12h10M5 15h8" stroke="#fff2d9" strokeWidth="1.1" />
      </g>
      <g fill="#804718" transform="translate(13 6) rotate(12 9 13)">
        <path d="M3 10a6 7 0 1 1 12 0c0 3-1 5-2 7H5c-1-2-2-4-2-7Zm3 9h6l-.5 4c-.3 2-4.7 2-5 0Z" />
        <path d="M4 8h10M4 12h10M5 15h8" stroke="#fff2d9" strokeWidth="1.1" />
      </g>
    </svg>
  );
}

export default function Jg82HeaderLinks({ teacher }) {
  return (
    <nav className="jg82-header-links" aria-label="六甲系統入口">
      <a className="jg82-entry-sail" href="https://class-5a-checkin.vercel.app/"
         target="_blank" rel="noopener noreferrer" aria-label="航海日誌" title="航海日誌（另開分頁）">
        <SailMark />
      </a>
      <a className="jg82-entry-footprints" href="https://class-score-system-two.vercel.app/"
         target="_blank" rel="noopener noreferrer" aria-label="行知錄" title="行知錄（另開分頁）">
        <FootprintsMark />
      </a>
      {teacher ? (
        <a className="jg82-entry-bank" href={JG82_BANK_URL}
           target="_blank" rel="noopener noreferrer" aria-label="知識銀行" title="知識銀行（另開分頁）">
          <BankMark />
        </a>
      ) : (
        <button className="jg82-entry-bank" type="button" disabled
                aria-label="知識銀行（僅教師可開啟）" title="知識銀行（僅教師可開啟）">
          <BankMark />
          <Lock className="jg82-entry-lock" aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}
