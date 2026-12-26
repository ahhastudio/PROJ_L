/** 마당용 아이콘. 단색 지도 표식과 분리해서 축소해도 외곽선과 색이 남는다. */
function seal(body: string): string {
  return '<svg viewBox="0 0 40 40" aria-hidden="true" stroke="#201622" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round">' + body + '</svg>';
}
export const journalIcons = {
  house: seal('<path d="M7 19h26v16H7z" fill="#fffdf8"/><path d="M2 21L20 5l18 16z" fill="#e23b30"/><path d="M16 35V25h8v10z" fill="#a9652f"/>'),
  skills: seal('<path d="M5 6h30v28H5z" fill="#fffdf8"/><path d="M5 6h15v14H5z" fill="#e23b30"/><path d="M20 20h15v14H20z" fill="#7a55cf"/><path d="M20 6h15v14H20z" fill="#ffc93a"/><path d="M5 20h15v14H5z" fill="#46a552"/>'),
  relics: seal('<path d="M3 29h34v6H3z" fill="#d18d4c"/><path d="M8 29V15l5-6 5 6v14z" fill="#7fc3f2"/><path d="M23 29l-2-9h13l-2 9z" fill="#e23b30"/><path d="M22 20q0-9 5.5-9T33 20" fill="none"/>'),
  guardians: seal('<path fill="#fff2c4" d="M20 19c6 0 11 6 11 11 0 4-4 5-6 4-3-1-7-1-10 0-2 1-6 0-6-4 0-5 5-11 11-11z"/><ellipse cx="7.5" cy="17" rx="4" ry="5" fill="#f4f7ff" transform="rotate(-24 7.5 17)"/><ellipse cx="15.2" cy="9.5" rx="4" ry="5.4" fill="#4aa8ff" transform="rotate(-8 15.2 9.5)"/><ellipse cx="24.8" cy="9.5" rx="4" ry="5.4" fill="#ff6a4a" transform="rotate(8 24.8 9.5)"/><ellipse cx="32.5" cy="17" rx="4" ry="5" fill="#46cf8c" transform="rotate(24 32.5 17)"/>'),
};
