// Small enamel alarm clock. The brass minute marks sit outside the moving raid track.
const ink = '#271728';
const pair = (shape: string) => shape + `<g transform="translate(204 0) scale(-1 1)">${shape}</g>`;
const foot = `<path d="M36 184l-13 29q-3 8 9 8h8l18-24" fill="#9d412f"/>
  <path d="M22 211l19 4 1 7H19z" fill="#ffc044" stroke-width="3"/>
  <path d="M32 205l4-9" stroke="#ffad56" stroke-width="3"/>`;
function bell(plus: boolean): string {
  return `<g class="bell ${plus ? 'plus' : 'minus'}"><g transform="translate(${plus ? 155 : 49} 36) rotate(${plus ? 27 : -27})">
  <path d="M-7-21v-6q7-6 14 0v6M-6 9v18H6V9" fill="#d67a29" stroke-width="4"/>
  <path d="M-34 12Q-33-20-4-23Q25-26 33 11Z" fill="#df7323"/>
  <path d="M-31 7Q-26-22-1-21Q18-21 23 6Z" fill="#ffc42c" stroke="none"/>
  <path d="M-26 3Q-21-14-6-16M1-16l3 .5" fill="none" stroke="#fff9ac" stroke-width="4"/>
  <path d="M-34 8Q-3 4 34 8l3 7q-36 4-74 0z" stroke-width="3.8" fill="#f39624"/>
  <path d="M-31 11q25-2 53-1" stroke="#ffe974" stroke-width="3"/>
  <path class="sign" d="M-8-4H9${plus ? 'M.5-12V4' : ''}"/></g></g>`;
}
const ticks = Array.from({length: 60}, (_, i) =>
  `<path transform="rotate(${i * 6} 102 126)" d="M102 36v${i % 5 ? 2 : 5}" stroke-width="${i % 5 ? 1.5 : 3.6}"/>`).join('');

export const FACE = `<svg class="face" viewBox="0 0 204 226" aria-hidden="true">
<g stroke="${ink}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
  ${pair(foot)}
  <g class="bells">
    <g class="hammer"><path d="M98 40V14h8v26" fill="#99503b"/><path d="M88 5Q102 0 116 5v9q-14 4-28 0Z" fill="#ffb72b" stroke-width="4"/>
    <path d="M93 8l11-1" stroke="#fff7b8" stroke-width="3"/></g>
    ${bell(false)}${bell(true)}
  </g>
  <circle class="body" cx="102" cy="126" r="96" />
  <path d="M10 130a92 92 0 0 1 184 0A94 94 0 0 0 10 130" class="lit" stroke="none"/>
  <path d="M9 139a94 94 0 0 0 186-1 99 99 0 0 1-186 1" class="dim" stroke="none"/>
  <path d="M16 94Q23 73 44 55M13 105l.6-2" stroke="#e2ebff" stroke-width="3.3" fill="none"/>
  <circle cx="102" cy="126" r="88" stroke-width="3" fill="#2b2547"/>
  <circle cx="102" cy="126" r="78" stroke-width="3.5" fill="#e29b42"/>
  <circle cx="102" cy="126" r="75" stroke-width="2.8" fill="#4f947e"/>
  <circle class="track" cx="102" cy="126" r="83"/>
  <circle class="trail" cx="102" cy="126" r="83" pathLength="1" stroke-dasharray="0 1"/>
  <g class="ways"></g>
  <g stroke="#ffd875">${ticks}</g>
  ${pair(`<path d="M7 113l8 4v18l-8 4-5-5v-16z" fill="#e99332" stroke-width="3.4"/><path d="M6 118v12" stroke="#fff0a2" stroke-width="3"/><circle cx="9" cy="126" r="2.6" stroke="none" fill="${ink}"/>`)}
  <path d="M88 216l14-9 14 9-14 7z" fill="#ffce50" stroke-width="3"/><path d="M97 216l5-4 5 4-5 3z" fill="#ae4034" stroke="none"/>
</g></svg>`;

const house = `
<g stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
<path fill="#ffc05a" d="M28 16V5h7v16M6 18h30v17H6z"/>
<path fill="#ffedac" stroke="none" d="M8 25l12-10 14 9v6H8z"/>
<path fill="#5795ac" d="M12 35V25q4-5 8 0v10M25 24h6v6h-6z" stroke-width="2.2"/>
<path d="M2 22Q9 16 17 5l6-2q7 12 17 16l-3 5-16-9-15 11z" fill="#dc4431"/>
<path d="M7 20L20 7l4 4" fill="none" stroke="#ffb452" stroke-width="2.7"/>
<path d="M4 36h34" stroke-width="4"/></g>`;
// 게임의 넓적한 머리, 세 가닥 머리카락, 짧은 넥타이와 아래로 축 처진 귀.
export const GOBLIN = `<svg viewBox="-1 0 76 49" aria-hidden="true">
<g stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
  <path d="M31 37l-2 5 7 1 5 5 4-6-3-6" fill="#fff6dc"/>
  <path d="M36 40l2 5 3-1-2-5" fill="#e43a2c" stroke="#8c2423" stroke-width="2"/>
  <path d="M34 10l-2-6-3-1m8 6 1-7 3-1m0 8 4-5 6-1" stroke="#263417" stroke-width="2.6" fill="none"/>
  <path class="skin" d="M17 22Q22 8 37 8t20 14q10-1 16 14-9-5-16-4-3 9-20 9T17 32q-7-1-16 4 6-15 16-14Z"/>
  <path d="M4 33q6-8 14-7l1 5q-8-2-15 2M70 33q-6-8-14-7l-1 5q8-2 15 2M17 28q9 12 37 4-4 9-21 7-16-1-16-11" fill="#315317" opacity=".49" stroke="none"/>
  <path d="M22 18q4-6 14-7" stroke="#f3ff96" stroke-width="2.4" opacity=".65" fill="none"/>
  <g class="open" stroke-width="1.9">
    <path d="M23 25a6 6 0 0 0 12 0zm16 0a6 6 0 0 0 12 0z" fill="#ffec89"/>
    <path d="M23 25a6 6 0 0 1 12 0zm16 0a6 6 0 0 1 12 0z" fill="#55882a"/>
    <path d="M29 25v1m16-1v1" stroke-width="5"/>
    <path d="M23 18l9-2m10 0 9 2" stroke-width="3.4"/>
  </g>
  <path class="shut" d="M23 25q5 6 11 0m6 0q6 6 11 0" fill="none"/>
  <path class="sigh" d="M33 36q4-3 8 0" stroke-width="2.3" fill="none"/>
  <ellipse class="roar" cx="37" cy="35.5" rx="5" ry="3.8" fill="#96302a" stroke-width="2"/>
  <path d="M35 26q-2 4 2 8 4-4 2-8" fill="#9ed557" stroke="#486326" stroke-width="1.7"/>
</g></svg>`;

export const CREST = `<svg viewBox="0 0 42 44" aria-hidden="true"><g stroke="${ink}" stroke-linejoin="round">
<path d="M2 10l9-1 10-6 10 6 9 1-2 16q-3 9-17 15Q7 35 4 26z" fill="#fcbd46" stroke-width="3.6"/>
<path d="M7 13l14-6 14 6-2 12q-3 7-12 11-10-4-12-11z" fill="#97373a" stroke-width="2"/>
<path d="M6 12l4-1 10-5" fill="none" stroke="#fff19b" stroke-width="3"/>
</g><g transform="translate(9 10) scale(.56)">${house}</g></svg>`;
