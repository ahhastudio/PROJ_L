import { ENDING } from '../ending-cinema';
import './editor.css';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import unions from '../data/unions.json';
import { GUARDIANS } from '../ui/seals';
import { orderCutCast } from '../render/cut-in';
import { makeStage, durations, beastsAt, type Mode } from './stage';
import { APPLIED, BASE, DRAFT, cutName, limits, loadBoard, parseBoard, published, put, sample, subject, track, type Board, type Pose } from './tracks';

const names = {sword:'검사',archer:'궁수',mage:'마법사',priest:'성직자'};
const beasts = {sword:'백호',archer:'청룡',mage:'주작',priest:'현무'};
const titles = {solo:'1인',duo:'2인',trio:'3인',squad:'4인',awaken:'각성',ending:'엔딩'};
const marks: Record<Mode,[number,string][]> = {
  solo:[[0,'시작'],[240,'등장'],[645,'돌진'],[860,'잔광']],
  duo:[[0,'시작'],[130,'선두'],[315,'합류'],[600,'힘 모으기'],[765,'당기기'],[850,'발사']],
  trio:[[0,'시작'],[125,'대열'],[250,'첫 타격'],[500,'두 번째'],[790,'마무리']],
  squad:[[0,'시작'],[240,'기 모으기'],[399,'눈 뜨기'],[610,'함성'],[747,'신수 등장'],[900,'정면 돌진']],
  awaken:[[0,'시작'],[210,'출현'],[480,'각성'],[750,'전환'],[980,'측면']],
  ending:([['hall','진입'],['clash','막기'],['grit','버티기'],['void','빛 속'],['dust','소멸'],['hush','왕관'],['scatter','왕관 가루']] as const).map(([at,name])=>[Math.ceil(1000*(ENDING[at]-ENDING.hall)/(ENDING.sky-ENDING.hall)),name]),
};
const colors = {sword:'#ff8076',archer:'#7ceaa5',mage:'#cf99ff',priest:'#ffdb78'};
const portraits = Object.fromEntries(CLASS_ORDER.map(cls=>[cls,new URL(`../ui/portraits/${cls}.png`,import.meta.url).href]));
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const btn = (id: string) => el<HTMLButtonElement>(id);
const choose = el<HTMLSelectElement>('cast'), lead = el<HTMLSelectElement>('main');
const canvas = el<HTMLCanvasElement>('view');
const seek = input('seek');
const pressed = (b: Element, yes: boolean) => b.setAttribute('aria-pressed',String(yes));
const clamp = (n:number, lo:number, hi:number) => Math.max(lo,Math.min(n,hi));
const button = (text: string, fn: ()=>void) => {
  const b = document.createElement('button');
  b.textContent=text; b.onclick=fn;
  return b;
};
const local = location.protocol === 'file:';
if (local) {
  document.querySelector('h1')!.textContent = '콘티 편집실 · 로컬';
  document.querySelector('header a')?.removeAttribute('href');
  document.querySelector('header a')?.removeAttribute('title');
  document.querySelector('footer a')?.remove();
  btn('apply').hidden = true;
  btn('save').classList.add('gold');
  document.querySelector('.tip strong')!.textContent = '온라인 콘티는 JSON으로 가져오세요';
  document.querySelector('.tip p')!.textContent = '작업을 공유할 때는 JSON 내보내기로 편집실과 같은 폴더에 저장하세요.';
}
const empty: Board = {version:1,tracks:{}};
let board = loadBoard(DRAFT) ?? loadBoard(APPLIED) ?? structuredClone(published);
let mode: Mode = 'duo', cast: ClassId[] = [], selected=1, at=600, tall=false, original=false;
let stage: Awaited<ReturnType<typeof makeStage>> | undefined;
let playing=false, startTime=0, startAt=0, dirty=true;
const previous: string[] = [], future: string[] = [];
let toastTimer=0;
function notice(text:string) {
  const box=el('notice');
  box.textContent=text; box.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=window.setTimeout(()=>box.hidden=true,2600);
}
function persist() {
  let ok=true;
  try { localStorage.setItem(DRAFT,JSON.stringify(board)); } catch { ok=false; }
  el('saved').textContent=ok?'이 기기에 저장됨':'저장 불가 · JSON 내보내기';
  el('saved').classList.toggle('warn',!ok);
  btn('undo').disabled=!previous.length; btn('redo').disabled=!future.length;
}
function checkpoint() {
  previous.push(JSON.stringify(board));
  if(previous.length>60) previous.shift();
  future.length=0;
}
function historyStep(from:string[],to:string[]) {
  const snapshot=from.pop();
  if(snapshot===undefined)return;
  pause(); to.push(JSON.stringify(board)); board=parseBoard(snapshot);
  original=false; persist(); refresh();
}
btn('undo').onclick=()=>historyStep(previous,future);
btn('redo').onclick=()=>historyStep(future,previous);

function id(i=selected) {
  if(mode==='awaken') return track(mode,tall,cast[0]);
  if(mode==='ending') return track(mode,tall,'camera');
  return track(cutName(cast),tall,subject(cast[i],beastsAt(mode,at)));
}
const keys=()=>board.tracks[id()]??[];
const pose=()=>sample(keys(),at);
function selectLayer(i:number) {
  pause(); selected=i; refresh();
}
let shownLayers='';
function drawLayers() {
  const tag=[mode,cast.join(),beastsAt(mode,at)].join('/');
  if(tag!==shownLayers) {
    shownLayers=tag;
    const list=el('layers');list.replaceChildren();
    const animal=beastsAt(mode,at);
    el('count').textContent=mode==='squad'?(animal?'신수':'영웅'):mode==='ending'?'마왕의 최후':mode==='awaken'?'최종 단계':'';
    cast.forEach((cls,i)=>{
      const b=button('',()=>selectLayer(i));
      if(mode==='ending') b.textContent='마왕 피격 카메라';
      else {
        if(animal) {
          const [,color,d]=GUARDIANS[cls];
          b.innerHTML='<svg viewBox="-18 -18 36 36" aria-hidden="true"><path fill="'+color+'" d="'+d+'"/></svg>';
        } else {
          const img=new Image();img.src=portraits[cls];img.alt='';b.append(img);
        }
        const label=document.createElement('span');
        const role=mode==='duo'?(i?'뒤 · ':'앞 · '):mode==='trio'?(i+1)+'번 · ':'';
        label.textContent=role+(animal?beasts[cls]:names[cls]);
        label.style.color=animal?GUARDIANS[cls][1]:colors[cls];
        b.append(label);
      }
      b.append(document.createElement('small'));list.append(b);
    });
  }
  Array.from(el('layers').children).forEach((b,i)=>{
    pressed(b,i===selected);
    const count=board.tracks[id(i)]?.length??0;
    b.querySelector('small')!.textContent=count?'◆ '+count:'';
  });
}
const fields: {prop:keyof Pose;range:HTMLInputElement;num:HTMLInputElement}[]=[];
let gesture=false;
function record(p: Pose, begin=true) {
  pause();
  if(begin) checkpoint();
  original=false;
  const clean:Pose={...BASE};
  for(const {prop} of fields) clean[prop]=clamp(Math.round(p[prop]*10)/10,limits[prop][0],limits[prop][1]);
  put(board,id(),at,clean);
  persist();refresh();
}
for(const [prop,title] of Object.entries({x:'X %',y:'Y %',scale:'크기 %',angle:'회전 °'}) as [keyof Pose,string][]) {
  const label=document.createElement('label'),range=document.createElement('input'),num=document.createElement('input');
  label.textContent=title;range.type='range';num.type='number';
  for(const n of [range,num]) {
    const [min,max]=limits[prop];n.min=String(min);n.max=String(max);n.step=n===range?'1':'0.1';n.setAttribute('aria-label',title+(n===num?' 숫자':''));
  }
  range.oninput=()=>{record({...pose(),[prop]:range.valueAsNumber},!gesture);gesture=true;};
  range.onchange=range.onblur=()=>{gesture=false;};
  num.onfocus=()=>pause();
  num.onchange=()=>{
    if(Number.isFinite(num.valueAsNumber)) record({...pose(),[prop]:num.valueAsNumber});
    num.value=String(pose()[prop]);
  };
  num.onkeydown=e=>{if(e.key==='Enter')num.blur();};
  fields.push({prop,range,num});label.append(range,num);el('fields').append(label);
}
function refresh() {
  dirty=true;
  drawLayers();
  const p=pose(), frames=keys();
  for(const {prop,range,num} of fields){
    range.value=String(p[prop]);
    if(document.activeElement!==num) num.value=String(Math.round(p[prop]*10)/10);
  }
  const hasKey=frames.some(k=>k.at===at);
  el('keyState').textContent=hasKey?'◆ 현재 키':frames.length?frames.length+'개 키':'키 없음';
  btn('add').disabled=hasKey;btn('remove').disabled=!hasKey;btn('clearTrack').disabled=!frames.length;
  btn('back').disabled=!frames.some(k=>k.at<at);btn('forward').disabled=!frames.some(k=>k.at>at);
  el('keys').replaceChildren(...frames.map(k=>{
    const b=button('',()=>jump(k.at));b.style.left=k.at/10+'%';
    b.title=(k.at*durations[mode]/1000).toFixed(3)+'초로 이동';b.setAttribute('aria-label',b.title);return b;
  }));
  seek.value=String(at);el('timeline').style.setProperty('--pos',at/10+'%');
  el('time').innerHTML=(at*durations[mode]/1000).toFixed(2)+' <span>/ '+durations[mode].toFixed(2)+' s</span>';
  Array.from(el('beats').children).forEach((b,i)=>pressed(b,at>=marks[mode][i][0] && at<(marks[mode][i+1]?.[0]??1001)));
  el('original').hidden=!original;pressed(btn('compare'),original);
}
function changeCast() {
  const members=choose.value.split('_') as ClassId[];
  const main=lead.value as ClassId;
  cast=mode==='squad'?['mage','archer','priest','sword']:orderCutCast(members.map(cls=>({cls})),main).map(h=>h.cls);
  selected=mode==='duo'?1:mode==='squad'?3:0;
  refresh();
}
function changeMain(){
  pause();
  const namesInScene=choose.value.split('_') as ClassId[];
  lead.replaceChildren(...namesInScene.map(c=>new Option('주인공 · '+names[c],c)));
  changeCast();
}
function changeMode(next: Mode) {
  pause();mode=next;original=false;
  const count=['solo','duo','trio','squad'].indexOf(mode)+1;
  const options=count>1?unions.filter(u=>u.members.length===count).map(u=>new Option(u.members.map(c=>names[c as ClassId]).join(' · '),u.id))
    :CLASS_ORDER.map(c=>new Option(beasts[c]+' · '+names[c],c));
  choose.replaceChildren(...options);
  if(local && mode==='duo') choose.value='sword_archer';
  choose.hidden=mode==='squad'||mode==='ending';
  lead.hidden=mode!=='duo'&&mode!=='trio';
  Array.from(el('modes').children).forEach((b,i)=>pressed(b,Object.keys(titles)[i]===mode));
  at={solo:620,duo:local?755:600,trio:190,squad:900,awaken:460,ending:430}[mode];
  el('beats').replaceChildren(...marks[mode].map(([pos,name])=>button(name,()=>jump(pos))));
  el('ticks').replaceChildren(...Array.from({length:11},(_,i)=>{
    const span=document.createElement('span');span.style.left=i*10+'%';span.textContent=(durations[mode]*i/10).toFixed(2);return span;
  }));
  el('note').textContent={
    solo:'발사 때 나오는 신수만 편집해요. 전투 배경은 생략했어요.',
    duo:'영웅을 움직이면 손끝의 빛도 따라가요. 가로와 세로는 따로 저장돼요.',
    trio:'타격 뒤 화면을 벗어난 영웅은 앞 시점에서 조절하세요.',
    squad:'1.75초에 영웅에서 신수로 편집 대상이 바뀌어요. 각 칸을 기준으로 움직여요.',
    awaken:'5단계 신수 각성 장면이에요. 안내 문구는 게임에서 표시돼요.',
    ending:'성 안에 들어온 뒤부터 왕관이 흩어질 때까지의 카메라를 조절해요. 진입 각도는 대표값이에요.',
  }[mode];
  changeMain();
}
choose.onchange=changeMain;lead.onchange=()=>{pause();changeCast();};
for(const mode of Object.keys(titles) as Mode[]) el('modes').append(button(titles[mode],()=>changeMode(mode)));
function resize() {
  const desk=el('desk'),screen=el('screen'),ratio=tall?9/16:16/9;
  const width=Math.max(1,Math.min(desk.clientWidth-24,(desk.clientHeight-24)*ratio));
  screen.style.width=Math.round(width)+'px';screen.style.height=Math.round(width/ratio)+'px';dirty=true;
}
new ResizeObserver(resize).observe(el('desk'));
el('aspect').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  pause();tall=!!i;document.body.classList.toggle('tall',tall);
  Array.from(el('aspect').children).forEach((c,j)=>pressed(c,i===j));
  resize();refresh();
});
btn('compare').onclick=()=>{original=!original;refresh();};
input('guide').onchange=()=>el('grid').hidden=!input('guide').checked;
function pause(){
  playing=false;btn('play').textContent='▶';btn('play').setAttribute('aria-label','재생');
}
function jump(n:number){pause();at=clamp(Math.round(n),0,1000);refresh();}
function play(){
  if(playing){pause();return;}
  if(!stage)return;
  if(at===1000)at=0;
  playing=true;startTime=performance.now();startAt=at;
  btn('play').textContent='Ⅱ';btn('play').setAttribute('aria-label','일시정지');
}
function render() {
  if(!stage || !dirty)return;
  dirty=false;stage.draw(mode,cast,at,original?empty:board);
}
function loop(now:number){
  if(playing) {
    const n=startAt+(now-startTime)*Number(el<HTMLSelectElement>('speed').value)/durations[mode];
    if(n>=1000&&!input('loop').checked) jump(1000);
    else {at=Math.round(n%1000);refresh();}
  }
  render();requestAnimationFrame(loop);
}
btn('play').onclick=play;
el('speed').onchange=()=>{startAt=at;startTime=performance.now();};
btn('start').onclick=()=>jump(0);
btn('prev').onclick=()=>jump(at-1000/60/durations[mode]);
btn('next').onclick=()=>jump(at+1000/60/durations[mode]);
seek.oninput=()=>jump(seek.valueAsNumber);
btn('add').onclick=()=>record(pose());
btn('reset').onclick=()=>record(BASE);
btn('back').onclick=()=>jump([...keys()].reverse().find(k=>k.at<at)?.at??0);
btn('forward').onclick=()=>jump(keys().find(k=>k.at>at)?.at??1000);
function remove(all:boolean){
  pause();checkpoint();original=false;
  const rest=all?[]:keys().filter(k=>k.at!==at);
  if(rest.length)board.tracks[id()]=rest;else delete board.tracks[id()];
  persist();refresh();
}
btn('remove').onclick=()=>remove(false);
btn('clearTrack').onclick=()=>remove(true);
let drag: {pointer:number; x:number; y:number; base:Pose; moved:boolean}|undefined;
canvas.onpointerdown=e=>{
  if(!stage||drag||e.button!==0)return;
  pause();render();
  const r=canvas.getBoundingClientRect();
  const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  const i=mode==='squad'?(x>=.5?1:0)+(y>=.5?2:0):cast.length>1?stage.pick(x,y):0;
  if(i>=0&&i<cast.length)selectLayer(i);
  canvas.setPointerCapture(e.pointerId);
  drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,base:pose(),moved:false};
};
canvas.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.pointer)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(!drag.moved&&Math.hypot(x,y)<2)return;
  const units=mode==='squad'?200:100;
  record({...drag.base,x:drag.base.x+x*units/canvas.clientWidth,y:drag.base.y+y*units/canvas.clientHeight},!drag.moved);
  drag.moved=true;
};
canvas.onlostpointercapture=()=>{drag=undefined;};
let wheelTime=-Infinity,wheelKey='';
canvas.addEventListener('wheel',e=>{
  if(!stage||e.deltaY===0)return;
  e.preventDefault();
  const now=performance.now(), k=id()+at;
  record({...pose(),scale:pose().scale+(e.shiftKey?1:5)*-Math.sign(e.deltaY)},now-wheelTime>350||k!==wheelKey);
  wheelTime=now;wheelKey=k;
},{passive:false});
document.addEventListener('keydown',e=>{
  if(el<HTMLDialogElement>('applyDialog').open||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;
  if(e.key===' '){e.preventDefault();play();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();btn(e.shiftKey?'redo':'undo').click();}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();btn(e.key==='ArrowLeft'?'prev':'next').click();}
  if(e.key==='Delete')btn('remove').click();
  if(e.key.toLowerCase()==='k')btn('add').click();
});
btn('save').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(board,null,2)],{type:'application/json'}));
  a.download='storyboard.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
btn('read').onclick=()=>{pause();input('file').click();};
input('file').onchange=async()=>{
  const file=input('file').files?.[0];if(!file)return;
  input('file').value='';
  try {
    const imported=parseBoard(await file.text());
    checkpoint();board=imported;persist();original=false;refresh();notice('전체 콘티를 불러왔어요. 실행 취소로 되돌릴 수 있어요.');
  } catch {notice('콘티 JSON 형식과 값을 확인하세요. 이전 작업은 유지했어요.');}
};
const dialog=el<HTMLDialogElement>('applyDialog');
btn('apply').onclick=()=>{pause();dialog.showModal();};
btn('cancel').onclick=()=>dialog.close();
function apply(on:boolean){
  dialog.close();
  try {
    if(on)localStorage.setItem(APPLIED,JSON.stringify(board));else localStorage.removeItem(APPLIED);
    notice(on?'다음 게임 실행부터 적용돼요.':'게임 구도를 원래대로 돌렸어요. 작업 중인 콘티는 유지돼요.');
  } catch { notice('이 브라우저에서 저장할 수 없어요. JSON으로 내보내세요.'); }
}
btn('confirm').onclick=()=>apply(true);
btn('unapply').onclick=()=>apply(false);
changeMode('duo');resize();persist();
makeStage(canvas).then(result=>{
  stage=result;resize();render();el('loading').hidden=true;
  requestAnimationFrame(loop);
}).catch(error=>{
  console.error(error);el('loading').textContent='게임 화면을 불러오지 못했어요. WebGL과 모델 파일을 확인해 주세요.';
});
