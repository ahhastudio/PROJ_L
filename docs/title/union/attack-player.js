// Local preview. Use the actual release frames of the 24 fps recordings.
(() => {
  const takes = [
    { id:'sword', lead:'sword', count:1, hit:7, join:23, title:'검사 · 얼음 검기' },
    { id:'archer', lead:'archer', count:1, hit:7, join:26, title:'궁수 · 번개 화살' },
    { id:'mage', lead:'mage', count:1, hit:7, join:23, title:'마법사 · 화염구' },
    { id:'2', lead:'sword', count:2, hit:100, title:'검사 · 궁수' },
    { id:'3', lead:'sword', count:3, hit:121, title:'검사 · 궁수 · 마법사' },
    { id:'4', lead:'sword', count:4, hit:98, title:'검사 · 궁수 · 마법사 · 성직자' },
  ];
  const library = document.getElementById('library');
  const player = document.createElement('section');
  library.classList.add('offline');
  player.innerHTML = `
    <div class="takes" role="group" aria-label="공격 종류">
      <button data-size="1">풀차징</button><button data-size="2">2인 합동기</button>
      <button data-size="3">3인 합동기</button><button data-size="4">4인 합동기</button>
    </div>
    <div class="actions">
      <select id="solo" aria-label="풀차징 영웅"></select>
      <strong id="heroes"></strong>
      <div role="group" aria-label="공격 연출" class="modes">
        <button data-mode="action" aria-pressed="true">코믹 액션</button>
        <button data-mode="lines" aria-pressed="false">글자 없이</button>
        <button data-mode="off" aria-pressed="false">원본</button>
      </div>
    </div>
    <figure>
      <div class="screen">
        <video playsinline loop preload="auto"></video>
        <attack-ink></attack-ink>
      </div>
      <div class="transport">
        <button id="play">재생</button>
        <input type="range" id="seek" min="0" max="139" value="99" step="1" aria-label="재생 위치">
        <output id="clock"></output>
        <button id="mute" aria-pressed="false">음소거</button>
        <button id="full">전체 화면</button>
      </div>
    </figure>
    <div class="play-options">
      <button id="replay">처음부터</button>
      <button id="jump">발사 구간</button>
      <button id="slow" aria-pressed="false">절반 속도</button>
      <button id="sequence" aria-pressed="false">이어보기</button>
    </div>
    <footer>← → 한 프레임씩 이동　·　스페이스 재생 및 일시 정지<br>다른 합동기 조합과 전체 컷씬은 개발 서버에서 볼 수 있어요.</footer>`;
  library.replaceChildren(library.querySelector('header'),player);
  const get = id => document.getElementById(id);
  const video = player.querySelector('video'), layer = player.querySelector('attack-ink');
  const figure = player.querySelector('figure'), slider = get('seek'), solo = get('solo');
  const sizes = player.querySelectorAll('[data-size]'), modes = player.querySelectorAll('[data-mode]');
  const fps = 24;
  let take, mode='action', poster=false, frame=0;
  for (const item of takes.filter(t=>t.count===1)) solo.add(new Option(item.title,item.id));
  const pressed = (el, value) => el.setAttribute('aria-pressed', String(value));
  function draw(seconds) {
    if (video.readyState<2 || video.seeking) return;
    frame = Math.min(+slider.max,Math.floor(seconds*fps+.001));
    slider.value = frame;
    get('clock').textContent=(frame/fps).toFixed(2)+' / '+video.duration.toFixed(2);
    if (mode==='off') layer.clear();
    else layer.paint(take.count,take.lead,frame/fps,(frame-take.hit)/fps,mode==='action',(frame-(take.join??Infinity))/fps);
  }
  function requestFrame() {
    video.requestVideoFrameCallback((_,meta)=>{ draw(meta.mediaTime); requestFrame(); });
  }
  if(video.requestVideoFrameCallback)requestFrame();
  else {
    const update = ()=>{ if(!video.paused)draw(video.currentTime);requestAnimationFrame(update); };
    update();
  }
  function seek(f) {
    poster=false;
    frame=Math.max(0, Math.min(+slider.max,f));
    video.currentTime=frame ? (frame+.05)/fps : 0;
  }
  function play() {
    if (poster) seek(0);
    video.play().catch(e=>{ if(e.name!=='AbortError')get('play').textContent='다시 재생'; });
  }
  function choose(t,preview=false) {
    take=t; poster=preview;
    layer.clear();
    for(const button of sizes)pressed(button,+button.dataset.size===t.count);
    solo.hidden=t.count!==1;
    if (!solo.hidden)solo.value=t.id;
    get('heroes').hidden=t.count===1;
    get('heroes').textContent=t.title;
    video.setAttribute('aria-label',t.title);
    video.src='./docs/title/union/team-'+(t.count===4?'clean':'action-'+t.id)+'.mp4';
    if(!preview)play();
  }
  video.onloadedmetadata=()=>{
    slider.max=Math.round(video.duration*fps)-1;
    video.playbackRate=video.defaultPlaybackRate;
    if(poster)video.currentTime=(take.hit+1.05)/fps;
  };
  video.onerror=()=>{ get('clock').textContent='파일을 열 수 없어요'; };
  video.onseeked=()=>draw(video.currentTime);
  video.onended=()=>{ if(!video.loop)choose(takes[(takes.indexOf(take)+1)%takes.length]); };
  video.onpause=video.onplay=()=>{get('play').textContent=video.paused?'재생':'정지';};
  slider.oninput=()=>seek(+slider.value);
  solo.onchange=()=>choose(takes.find(t=>t.id===solo.value));
  for(const button of sizes)button.onclick=()=>choose(takes.find(t=>t.id===(button.dataset.size==='1'?solo.value:button.dataset.size)));
  for(const button of modes)button.onclick=()=>{
    mode=button.dataset.mode;
    for(const item of modes)pressed(item,item===button);
    draw(frame/fps);
  };
  get('play').onclick=video.onclick=()=>video.paused?play():video.pause();
  get('replay').onclick=()=>{seek(0);play();};
  get('jump').onclick=()=>{seek(take.hit-12);play();};
  get('slow').onclick=function(){
    video.defaultPlaybackRate=video.playbackRate=video.playbackRate===1 ? .5 : 1;
    pressed(this,video.playbackRate===.5);
  };
  get('sequence').onclick=function(){
    video.loop=!video.loop;
    pressed(this,!video.loop);
    if (!video.loop)choose(takes[0]);
  };
  get('mute').onclick=function(){video.muted=!video.muted;pressed(this,video.muted);};
  get('full').hidden=!document.fullscreenEnabled;
  get('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():figure.requestFullscreen();
  new ResizeObserver(()=>draw(frame/fps)).observe(layer);
  document.addEventListener('keydown',e=>{
    if(e.target===solo || e.target===slider || e.metaKey || e.ctrlKey || e.altKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();video.pause();seek(frame+(e.key==='ArrowLeft'?-1:1));
    } else if (e.code==='Space' && e.target===document.body) {
      e.preventDefault(); get('play').click();
    }
  });
  choose(takes.at(-1),true);
})();
