import { defineConfig } from 'vitest/config';

export default defineConfig({
  // astra/: 다른 모델이 작업하는 별도 작업 폴더(git worktree). 본 게임의 서버가 그 안의 변경에 반응하지 않게 한다
  server: { watch: { ignored: ['**/astra/**', '**/.astra/**'] } },
  build: {
    rolldownOptions: { input: ['index.html', 'raid.html', 'guardian.html', 'house.html', 'cutscenes.html', 'motion.html', 'storyboard.html', 'muscular.html', 'models.html', 'model.html', 'cat.html'] },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
