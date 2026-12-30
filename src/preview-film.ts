/** 짧은 비교 영상은 재생 전에 한 편만 전부 받아 둔다. 재생·탐색 중 네트워크를 기다리지 않는다. */
export async function previewFilm(id: 'four_base' | 'four_chase' | 'four_flyby' | 'four_compare', title: string,
                                  finish: () => void, onError?: () => void): Promise<void> {
  const video = document.createElement('video');
  const curtain = document.getElementById('curtain')!, status = document.getElementById('status')!;
  const start = document.getElementById('start-film')!, leave = document.getElementById('leave')!;
  const tall = (id === 'four_base' || id === 'four_chase') && matchMedia('(orientation: portrait)').matches;
  const clip = 'cutscenes/' + id.replace('_', '-') + (tall ? '-tall' : '') + '.mp4';
  video.setAttribute('aria-label', title);
  video.controls = true;
  video.playsInline = true;
  video.preload = 'auto';
  status.textContent = '60fps 영상 불러오는 중';
  if (location.protocol === 'file:') {
    video.src = './public/' + clip;
  } else {
    if (!video.canPlayType('video/mp4; codecs="avc1.640020, mp4a.40.2"')) throw new Error('H.264 unavailable');
    // 같은 경로에 다시 올린 정면 돌진 영상의 이전 편집본이 브라우저에 남아 있을 수 있다.
    const revision = id === 'four_flyby' || id === 'four_compare' ? '?v=2' : '';
    const response = await fetch('./' + clip + revision);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    video.src = URL.createObjectURL(await response.blob());
  }
  // 재생이 끝나도 같은 영상으로 되감는다. 문서를 떠나면 브라우저가 blob URL을 해제한다.
  document.getElementById('theater')!.prepend(video);
  const play = async () => {
    try {
      await video.play();
      start.hidden = true;
      curtain.hidden = true;
      leave.hidden = false;
    } catch (e) {
      // 소리 있는 자동 재생이 차단된 브라우저에서는 첫 장면을 건너뛰지 않는다.
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) throw e;
      status.textContent = '60fps';
      start.hidden = false;
      start.focus();
    }
  };
  // 사용자가 재생을 누른 뒤에야 디코더 오류를 알려 주는 브라우저도 있다.
  const fallback = () => {
    if (onError) {
      start.hidden = true;
      document.getElementById('again')!.onclick = null;
      onError();
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('play', 'live');
    location.replace(url);
  };
  video.onended = finish;
  start.onclick = () => void play().catch(fallback);
  document.getElementById('again')!.onclick = e => {
    e.preventDefault();
    video.currentTime = 0;
    void play().catch(fallback);
  };
  await play();
  video.onerror = fallback;
}
