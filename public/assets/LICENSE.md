# 3D 모델 출처와 라이선스

이 폴더의 glb 파일은 모두 Quaternius(https://quaternius.com)의 CC0 1.0 Universal(퍼블릭 도메인) 에셋이다.
라이선스 전문: https://creativecommons.org/publicdomain/zero/1.0/

| 파일 | 팩 | 출처 | 라이선스 | 바꾼 점 |
| --- | --- | --- | --- | --- |
| `skeleton.glb` | Animated Monster Pack (Skeleton) | https://quaternius.com/packs/animatedmonster.html (내려받기: https://quaternius.itch.io/lowpoly-animated-monsters) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Running·Attack·Death)만 남김 |
| `spider.glb` | Easy Enemy Pack (Spider) | https://quaternius.com/packs/easyenemy.html (내려받기: https://quaternius.itch.io/animated-easy-enemies) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Walk·Attack·Death)만 남김 |

불러올 때 재질은 게임의 툰 재질로 바꾸고(원래 색 유지) 외곽선을 붙인다(`src/render/assets.ts`).
