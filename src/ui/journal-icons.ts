/** 마당용 아이콘. 단색 지도 표식과 분리해서 축소해도 외곽선과 색이 남는다. */
function seal(body: string): string {
  return '<svg viewBox="0 0 40 40" aria-hidden="true" stroke="#201622" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round">' + body + '</svg>';
}
export const journalIcons = {
  skills: seal('<path d="M18 33V21L8 15M21 24l11-12M20 25V8" fill="none" stroke-width="5"/><path fill="#79d795" d="M3 11h10l2 9-9 1zM27 8l10 1-2 10-10-2z"/><path fill="#52c8ff" d="M20 2l7 8-7 7-7-7z"/><path fill="#ffb532" d="M13 36l3-10h8l4 10z"/><path stroke="#fff" d="M18 10l2-3"/>'),
  map: seal('<path fill="#f1ce88" d="M4 8l10-4 12 5 9-4 2 26-11 5-12-5-11 5z"/><path fill="#76c6aa" d="M4 20l10-6 12 4 10-4v7l-10 4-12-5-10 7z" stroke="none"/><path d="M14 6v23M26 11v22" stroke="#986440" stroke-width="1.8"/><path fill="none" stroke-dasharray="1 4" d="M8 28q6-17 18-12"/><path d="M24 11l9 8m0-9-9 10" stroke="#b72b2f" stroke-width="4"/>'),
  book: seal('<path fill="#ffe1a0" d="M5 8l23-5 6 26-23 7q-6 0-6-5z"/><path fill="#9954ae" d="M5 9l26-6 5 24-24 5q-5 1-6 4z"/><path fill="#653477" d="M5 9l6-2 4 24-8 3z"/><path fill="#ffd95b" d="M23 8l3 6 6 2-5 3-2 6-4-5-5-1 4-5z"/><path fill="#f1524d" d="M18 31l8-2v9l-4-2-3 2z"/>'),
  guardians: seal('<path fill="#fff2c4" d="M20 19c6 0 11 6 11 11 0 4-4 5-6 4-3-1-7-1-10 0-2 1-6 0-6-4 0-5 5-11 11-11z"/><ellipse cx="7.5" cy="17" rx="4" ry="5" fill="#f4f7ff" transform="rotate(-24 7.5 17)"/><ellipse cx="15.2" cy="9.5" rx="4" ry="5.4" fill="#4aa8ff" transform="rotate(-8 15.2 9.5)"/><ellipse cx="24.8" cy="9.5" rx="4" ry="5.4" fill="#ff6a4a" transform="rotate(8 24.8 9.5)"/><ellipse cx="32.5" cy="17" rx="4" ry="5" fill="#46cf8c" transform="rotate(24 32.5 17)"/>'),
  auto: seal('<path d="M6 19A14 14 0 0 1 29 9l4-4 2 12-12-2 3-3A10 10 0 0 0 10 19zM34 21A14 14 0 0 1 11 31l-4 4-2-12 12 2-3 3A10 10 0 0 0 30 21z" fill="#6def96" stroke-width="2.1"/><path fill="#ffaf29" d="M21 10l-7 11h5l-2 9 10-12h-6z" stroke-width="1.8"/>'),
};
