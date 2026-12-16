import '../ui/portrait.css';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import { clip, type Mode } from './clip';
import { studio, type View } from './studio';

const by = (id:string) => document.getElementById(id)!;
const input = (id:string) => by(id) as HTMLInputElement;
const names = { sword:'검사',archer:'궁수',mage:'마법사',priest:'성직자' };
const variants = {
  sword:['발도 시안','기존 회전 베기'], archer:['활 모션 시안','기존 모션'],
  mage:null, priest:['신의 심판','기존 회전 점프'],
};
const colors = { sword:'#ff8666',archer:'#89c96c',mage:'#bd94ed',priest:'#ffd267' };
const canvas = by('stage') as HTMLCanvasElement;
const seek = input('seek');
const query = new URLSearchParams(location.search);
let hero = CLASS_ORDER.find(k=>k===query.get('hero')) ?? 'sword';
let mode:Mode = query.get('mode')==='tap' ? 'tap' : query.get('mode')==='auto' ? 'auto' : 'full';
let draw = query.get('variant')!=='base';
let walkOffset:number|null=0;
let walkOnly=query.get('mode')==='walk';
let speed = 1, t=0, playing = !query.has('pause');
let active = clip(hero,mode);
let stage:Awaited<ReturnType<typeof studio>>;
let dirty = true;

function mark(group:string, value:string){
  for(const b of by(group).querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.value===value));
}
function buttons(group:string, action:(value:string)=>void) {
  for(const b of by(group).querySelectorAll('button')) b.onclick=()=> {
    mark(group,b.value); action(b.value); dirty=true;
  };
}
function duration() {
  return walkOnly ? active.lead : active.duration;
}
function timeline() {
  seek.max=String(duration());
  by('walk').setAttribute('aria-pressed',String(walkOnly));
  by('strike').hidden=by('mark').hidden=walkOnly;
  by('track').style.setProperty('--hit',100*active.strike/active.duration+'%');
}
function change(keep=false) {
  const old=active;
  active=clip(hero,mode);
  if(!keep && !walkOnly) {
    if(playing)t=0;
    else if(t>=old.lead)t=Math.min(active.duration,active.strike+t-old.strike);
    walkOffset=0;
  }
  mark('roster',hero);mark('mode',mode);mark('variant',draw?'draw':'base');
  by('name').textContent=names[hero];
  by('number').textContent='HERO  0'+(CLASS_ORDER.indexOf(hero)+1);
  const labels=variants[hero];
  by('variant').hidden=!labels;
  labels?.forEach((text,i)=>by('variant').children[i].textContent=text);
  by('trailLabel').textContent=hero==='priest' && draw ? '이펙트' : '잔상';
  input('trail').parentElement!.hidden=hero==='archer';
  timeline();
  stage.select(active,!!labels && draw);
  dirty=true;
}
function play(on:boolean) {
  if(on && t>=duration())t=0;
  playing=on;
  by('play').setAttribute('aria-label',on?'일시정지':'재생');
  by('glyph').setAttribute('d',on?'M6 4h4v16H6zM14 4h4v16h-4z':'M6 3l14 9-14 9z');
  dirty=true;
}
function pauseAt(time:number) {
  play(false); t=Math.min(duration(),Math.max(0,time));
}
function frame(){
  if(t<active.lead && walkOffset===null)walkOffset=0;
  const sampleTime=walkOnly && t>=active.lead ? 0 : t;
  stage.render(active,sampleTime,input('trail').checked,walkOffset);
  seek.value=String(t);
  by('track').style.setProperty('--pos',100*t/duration()+'%');
  const phase = active.sample(sampleTime).phase;
  by('phase').textContent=hero==='priest' && draw && phase==='차지' ? '기도' : phase;
  by('phase').dataset.strike=String(phase==='발사');
  by('time').textContent=t.toFixed(3)+' / '+duration().toFixed(3)+' s';
  dirty=false;
}
let last=0;
function animate(now:number) {
  const dt=last ? Math.min(.08,(now-last)/1000) : 0;
  last=now;
  if(playing){
    t+=dt*speed;
    if(t>=duration()) {
      if(input('loop').checked)t%=duration();
      else pauseAt(duration());
    }
  }
  if(dirty||playing)frame();
  requestAnimationFrame(animate);
}

function orbit() {
  const touches=new Map<number, {x:number;y:number}>();
  const span=()=>{const [p,q]=[...touches.values()]; return Math.max(1,Math.hypot(q.x-p.x,q.y-p.y));};
  const adjust=(dx:number,dy:number,k:number)=>{
    stage.orbit(dx,dy,k);mark('camera','free');dirty=true;
  };
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  };
  canvas.onpointermove=e=>{
    const p=touches.get(e.pointerId);
    if(!p)return;
    const before=touches.size===2 ? span() : 0;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(before)adjust(0,0,before/span());
    else adjust(e.clientX-p.x,e.clientY-p.y,1);
  };
  canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
  canvas.onwheel=e=>{e.preventDefault();adjust(0,0,Math.exp(e.deltaY*.001));};
}

async function init(){
  stage=await studio(canvas);
  for(const cls of CLASS_ORDER) {
    const b=document.createElement('button');
    b.value=cls;
    b.innerHTML='<span class="portrait portrait-'+cls+'"></span>'+names[cls];
    b.style.setProperty('--accent',colors[cls]);
    by('roster').append(b);
  }
  buttons('roster',v=>{hero=v as ClassId;change();});
  buttons('mode',v=>{mode=v as Mode;change();});
  buttons('variant',v=>{draw=v==='draw';change(true);});
  buttons('camera',v=>stage.angle(v as View));
  buttons('speed',v=>{speed=Number(v);});
  mark('speed','1');mark('camera','three');
  by('play').onclick=()=>play(!playing);
  by('restart').onclick=()=>{walkOffset=0;t=0;play(true);};
  by('walk').onclick=()=>{
    walkOnly=!walkOnly;
    if(walkOnly && t>=active.lead){ t=0;walkOffset=0; }
    timeline();
    play(true);
  };
  by('attack').onclick=()=>{
    const step=active.walk(t,walkOffset,.13);
    walkOffset=step.weight>.5 ? step.time-active.lead : null;
    walkOnly=false;
    timeline();
    t=active.lead;
    play(true);
  };
  by('prev').onclick=()=>pauseAt(t-1/60);
  by('next').onclick=()=>pauseAt(t+1/60);
  by('strike').onclick=()=>{walkOnly=false;timeline();pauseAt(active.strike);};
  seek.oninput=()=>pauseAt(Number(seek.value));
  seek.onpointerdown=()=>play(false);
  input('trail').onchange=()=>{dirty=true;};
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement && e.target!==seek)return;
    const action=({Space:'play',KeyW:'walk',KeyA:'attack',KeyF:'strike',ArrowLeft:'prev',ArrowRight:'next'} as Record<string,string>)[e.code];
    if(!action)return;
    e.preventDefault();
    if(!e.repeat||e.code.startsWith('Arrow'))by(action).click();
  });
  new ResizeObserver(()=>{dirty=true;}).observe(canvas);
  orbit();
  change();
  if(!playing && !walkOnly)t=active.strike;
  play(playing);
  frame();
  by('loading').hidden=true;
  requestAnimationFrame(animate);
}
init().catch(err=>{
  console.error(err);
  by('loading').textContent='미리보기를 열 수 없어요. '+String(err);
});
