// 화면에 쓰는 수 표기. 큰 수는 1.2K·3.4M 식으로 줄이고, 깨진 값(NaN·음수·무한)은 0으로 보인다.

const UNITS: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];

/** 소수 첫째 자리까지 버림. 나눗셈의 부동소수 오차(5.6e9/1e9 = 5.599…)로 한 칸 내려가지 않게 아주 작은 값을 더한다. */
const floor1 = (v: number): string => (Math.floor(v * 10 + 1e-9) / 10).toFixed(1);

/** 1000 미만은 정수, 이상은 1.2K·3.4M·5.6B·7.8T, 1000T 이상은 1.2e15 꼴. NaN·음수·무한은 '0'. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < 1000) return String(Math.floor(n));
  if (n >= 1e15) {
    const exp = Math.floor(Math.log10(n));
    let mant = n / 10 ** exp;
    if (mant < 1) mant = 1;       // log10의 오차로 지수가 한 칸 커진 경우
    return `${floor1(mant)}e${exp}`;
  }
  for (const [size, unit] of UNITS) if (n >= size) return `${floor1(n / size)}${unit}`;
  return String(Math.floor(n));
}

/** 미터, 천 단위 쉼표, 소수는 버림: '312m', '1,234m'. */
export function formatDistance(m: number): string {
  const v = Number.isFinite(m) && m > 0 ? Math.floor(m) : 0;
  return `${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}m`;
}

/** 플레이 시간(초, 버림): '45초', '2분 05초', '1시간 02분 03초'. 깨진 값은 '0초'. */
export function formatPlayTime(s: number): string {
  const t = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}h ${pad(m)}m ${pad(sec)}s`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

/** 남은 시간(초)을 올림해 '1:05'. */
export function formatClock(s: number): string {
  const n = Number.isFinite(s) && s > 0 ? Math.ceil(s) : 0;
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/** 남은 시간(초)을 올림해 '45초'. */
export function formatSeconds(s: number): string {
  return `${Number.isFinite(s) && s > 0 ? Math.ceil(s) : 0}s`;
}
