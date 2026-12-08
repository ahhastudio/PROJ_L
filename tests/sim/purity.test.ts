import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN =
  /from ['"]three|document\.|window\.|localStorage|Math\.random|Date\.|performance\.|\.\.\/(render|ui|save)/;

function listTs(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listTs(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('src/sim 순수성', () => {
  const files = listTs(join(__dirname, '../../src/sim'));

  it('검사할 파일이 있다', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('three, DOM, 저장소, 시간, Math.random, 상위 계층을 쓰지 않는다', () => {
    const offenders = files.filter((f) => FORBIDDEN.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
