/** 마당용 아이콘. 단색 지도 표식과 분리해서 축소해도 외곽선과 색이 남는다. */
function seal(body: string): string {
  return '<svg viewBox="0 0 40 40" aria-hidden="true" stroke="#201622" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round">' + body + '</svg>';
}
export const journalIcons = {
  house: seal('<path d="M7 19h26v16H7z" fill="#fffdf8"/><path d="M2 21L20 5l18 16z" fill="#e23b30"/><path d="M16 35V25h8v10z" fill="#a9652f"/>'),
  skills: seal('<path d="M5 6h30v28H5z" fill="#fffdf8"/><path d="M5 6h15v14H5z" fill="#e23b30"/><path d="M20 20h15v14H20z" fill="#7a55cf"/><path d="M20 6h15v14H20z" fill="#ffc93a"/><path d="M5 20h15v14H5z" fill="#46a552"/>'),
  scenes: seal('<path d="M4 15h32v20H4z" fill="#7fc3f2"/><path d="M3.500 14.500L5 7l31-3 .8 7.500z" fill="#fff6dd"/><path d="M12 6.500l4 6.500M21 5.600l4 6.600M30 4.800l4 6.500" fill="none"/><path d="M15.500 19.200l11 5.800-11 5.800z" fill="#e23b30"/>'),
  relics: seal('<path d="M3 29h34v6H3z" fill="#d18d4c"/><path d="M8 29V15l5-6 5 6v14z" fill="#7fc3f2"/><path d="M23 29l-2-9h13l-2 9z" fill="#e23b30"/><path d="M22 20q0-9 5.5-9T33 20" fill="none"/>'),
};
