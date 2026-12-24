/** 임시로 빌린 장면과 렌더러 상태를 역순으로 되돌린다. 한 단계가 실패해도 나머지는 정리한다. */
export class WarmupScope {
  private readonly undo: (() => void)[] = [];

  defer(restore: () => void): void { this.undo.push(restore); }

  own<T extends { dispose(): void }>(item: T): T {
    this.defer(() => item.dispose());
    return item;
  }

  close(): void {
    while (this.undo.length) {
      try { this.undo.pop()!(); }
      catch (err) { console.warn('로딩 중 빌린 장면을 정리하지 못했습니다', err); }
    }
  }
}

/** 선택 모델을 기다리느라 첫 화면이 늦어지지 않게 한다. 모델은 도착하는 대로 원래 자리에 붙는다. */
export async function waitForModels(loading: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([loading, new Promise<void>(resolve => { timer = setTimeout(resolve, ms); })]);
  } finally { clearTimeout(timer); }
}

interface Program {
  isReady?(): boolean;  // Three.js의 WebGLProgram에 있지만 타입 선언에는 없다
  getUniforms(): unknown;
  getAttributes(): unknown;
}

/** 마감 이후에는 셰이더의 변수 목록을 조회하지 않는다. 준비 전 조회는 드라이버에서 동기로 대기한다. */
export async function waitForPrograms(programs: readonly Program[], deadline: number): Promise<boolean> {
  while (performance.now() < deadline) {
    if (programs.every(p => p.isReady?.())) {
      for (const p of programs) {
        if (performance.now() >= deadline) return false;
        p.getUniforms();
        if (performance.now() >= deadline) return false;
        p.getAttributes();
      }
      return performance.now() < deadline;
    }
    const remaining = deadline - performance.now();
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.min(16, remaining)));
  }
  return false;
}
