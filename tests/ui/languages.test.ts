import { describe, expect, it } from 'vitest';
import { HOUSE_SKINS, isHouseSkin, isLanguage, LANGUAGE_HOME, LANGUAGES, loadOptions, saveOptions, systemLanguage } from '../../src/options';
import { temporaryStorage } from '../../src/save/save';
import zh from '../../src/data/zh-CN.json';
import de from '../../src/data/de.json';
import es from '../../src/data/es.json';
import pt from '../../src/data/pt-BR.json';
import tr from '../../src/data/tr.json';
import ja from '../../src/data/ja.json';
import { POWER_ART } from '../../src/attack-evolution';
import nodes from '../../src/data/nodes.json';

describe('언어 옵션', () => {
  it.each(Object.keys(LANGUAGES))('%s 설정을 저장하고 다시 읽는다', language => {
    if (!isLanguage(language)) throw new Error(language);
    const kv = temporaryStorage();
    saveOptions(kv, { ...loadOptions(kv), language });
    expect(loadOptions(kv).language).toBe(language);
  });

  it('주택은 언어를 바꿔도 유지되며 예전 옵션은 기본 집으로 시작한다', () => {
    const kv = temporaryStorage();
    expect(loadOptions(kv).houseSkin).toBe('original');
    for (const houseSkin of Object.keys(HOUSE_SKINS)) {
      if (!isHouseSkin(houseSkin)) throw new Error(houseSkin);
      saveOptions(kv, { ...loadOptions(kv), houseSkin, language: 'ja' });
      saveOptions(kv, { ...loadOptions(kv), language: 'es' });
      expect(loadOptions(kv)).toMatchObject({ houseSkin, language: 'es' });
    }
    expect(isHouseSkin('constructor')).toBe(false);
    expect(isHouseSkin('en')).toBe(false);
  });

  it('처음 켜면 컴퓨터의 언어로 시작하고, 게임에 없는 언어는 다음 언어나 영어로 넘어간다', () => {
    expect(systemLanguage(['ko-KR'])).toBe('en');
    expect(systemLanguage(['ja-JP', 'en-US'])).toBe('ja');
    expect(systemLanguage(['pt-PT'])).toBe('pt-BR');
    expect(systemLanguage(['zh_TW'])).toBe('zh-CN');
    expect(systemLanguage(['fr-FR', 'de-AT', 'en'])).toBe('de');
    expect(systemLanguage(['fr'])).toBe('en');
    expect(systemLanguage([])).toBe('en');
  });

  it('언어마다 다른 집이 하나씩 처음부터 열리고, 나중에 언어를 바꿔도 그 집은 남는다', () => {
    expect(new Set(Object.values(LANGUAGE_HOME)).size).toBe(Object.keys(LANGUAGES).length);
    const kv = temporaryStorage();
    kv.setItem('lazyhero.options.v1', JSON.stringify({ language: 'ja' }));      // 이 기능이 없던 때의 설정
    expect(loadOptions(kv).home).toBe('jp');
    saveOptions(kv, { ...loadOptions(kv), language: 'de' });
    expect(loadOptions(kv)).toMatchObject({ language: 'de', home: 'jp' });
  });

  it('지원하지 않는 언어와 상속 속성은 선택할 수 없다', () => {
    expect(isLanguage('pt')).toBe(false);
    expect(isLanguage('constructor')).toBe(false);
  });

  for (const [lang, catalog] of Object.entries({ de, es, 'pt-BR': pt, tr, ja })) {
    it(lang + ' 번역의 키와 치환 값이 원문과 일치한다', () => {
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(zh).sort());
      const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort();
      for (const [source, translation] of Object.entries(catalog)) {
        expect(translation, source).not.toBe('');
        expect(slots(translation), source).toEqual(slots(source));
      }
    });
  }

  for (const [lang, catalog] of Object.entries({ zh, de, es, 'pt-BR': pt, tr, ja })) {
    it(lang + ' 번역에 모든 노드의 이름과 설명이 모두 있다', () => {
      const dict = catalog as Record<string, string>;
      expect(dict['Field visuals']).toBeTruthy();
      for (const { names } of Object.values(POWER_ART)) {
        for (const name of names) expect(dict[name], name).toBeTruthy();
      }
      for (const n of nodes) {
        expect(dict[n.name], n.name).toBeTruthy();
        expect(dict[n.desc], n.desc).toBeTruthy();
      }
    });
  }
});
