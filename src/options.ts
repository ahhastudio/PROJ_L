// 옵션(저장과 따로 기억한다).
import type { KV } from './save/save';

const KEY = 'lazyhero.options.v1';

export const LANGUAGES = {
  en: 'English', de: 'Deutsch', es: 'Español', 'pt-BR': 'Português (Brasil)',
  tr: 'Türkçe', ja: '日本語', 'zh-CN': '简体中文', ko: '한국어 (타이틀)',
} as const;
export type Language = keyof typeof LANGUAGES;

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value);
}

export const HOUSE_SKINS = {
  original: 'Sleepy cottage', us: 'American porch', de: 'German timber house',
  es: 'Spanish villa', br: 'Brazilian veranda', tr: 'Ottoman house',
  jp: 'Japanese minka', cn: 'Chinese pavilion', kr: 'Korean hanok',
} as const;
export type HouseSkin = keyof typeof HOUSE_SKINS;

export function isHouseSkin(value: unknown): value is HouseSkin {
  return typeof value === 'string' && Object.hasOwn(HOUSE_SKINS, value);
}

export interface Options {
  houseSkin: HouseSkin;
  language: Language;
  /** 마우스 감도 배율 */
  mouse: number;
  /** 화면 흔들림 배율 */
  shake: number;
  volume: number;
  music: number;
  ambience: number;
  uiVolume: number;
  /** 컷씬(합동기 컷인, 성 공격, 출정, 드래곤, 고용, 신수)을 저절로 넘긴다. 빨랫줄의 단추로 켜고 끈다 */
  skipScenes: boolean;
}

export const OPTION_RANGE: Record<Exclude<keyof Options, 'language' | 'houseSkin' | 'skipScenes'>, readonly [number, number]> = { mouse: [0.3, 2], shake: [0, 1], volume: [0, 1], music: [0, 1], ambience: [0, 1], uiVolume: [0, 1] };
export const SLIDERS = ['music', 'ambience', 'volume', 'uiVolume', 'mouse', 'shake'] as const;
export const SLIDER_NAMES = {
  volume: 'Sound Effects', music: 'Music', ambience: 'Ambience', uiVolume: 'UI Sounds',
  mouse: 'Mouse Speed', shake: 'Screen Shake',
} as const;

export function loadOptions(kv: KV): Options {
  const out: Options = { language: 'en', houseSkin: 'original', mouse: 1, shake: 1, volume: .7, music: .7, ambience: .7, uiVolume: .7, skipScenes: false };
  try {
    const o = JSON.parse(kv.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    if (isHouseSkin(o?.houseSkin)) out.houseSkin = o.houseSkin;
    if (isLanguage(o?.language)) out.language = o.language;
    out.skipScenes = o?.skipScenes === true;
    // 기존 저장의 음소거 및 효과음 음량을 새 채널도 이어받는다.
    for (const k of SLIDERS) {
      const v = o?.[k] ?? (k === 'music' || k === 'ambience' || k === 'uiVolume' ? o?.volume : undefined), [lo, hi] = OPTION_RANGE[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(hi, Math.max(lo, v));
    }
  } catch {
    // 망가진 옵션은 기본값으로
  }
  return out;
}

export function saveOptions(kv: KV, o: Options): void {
  try { kv.setItem(KEY, JSON.stringify(o)); } catch { /* 저장 실패는 무시한다 */ }
}
