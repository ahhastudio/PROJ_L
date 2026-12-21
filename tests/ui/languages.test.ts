import { describe, expect, it } from 'vitest';
import { HOUSE_SKINS, isHouseSkin, isLanguage, LANGUAGES, loadOptions, saveOptions } from '../../src/options';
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
