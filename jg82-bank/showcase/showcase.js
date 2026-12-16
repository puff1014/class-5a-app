import originalView from './v16.html?raw';
import './showcase.css';

// Version 16 of the approved knowledge bank design runs entirely in the iframe.
const demoPolicy = [
  "default-src 'none'",
  // Hash of the single inline script in the original version 16 HTML.
  "script-src 'sha256-rBubJXM1gEfKttlLHvoCTYBXK0iriMieiIKluV6e7L0='",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

export function showBankShowcase(teacherSetupEnabled) {
  const frame = document.getElementById('bank-showcase-frame');
  frame.srcdoc = originalView.replace(
    '<head>',
    `<head><meta http-equiv="Content-Security-Policy" content="${demoPolicy}">`,
  );
  document.getElementById('showcase-wallet-entry').hidden = !teacherSetupEnabled;
  document.getElementById('showcase-teacher-entry').hidden = !teacherSetupEnabled;
  document.getElementById('bank-account-view').hidden = true;
  document.getElementById('bank-showcase').hidden = false;
}
