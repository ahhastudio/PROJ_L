# 3D 모델 출처와 라이선스

이 폴더의 파일은 직접 만든 `beasts.glb`를 빼고 모두 CC0 1.0 Universal(퍼블릭 도메인) 에셋이다. 나머지 glb는 Quaternius(https://quaternius.com)와 Kay Lousberg(https://www.kaylousberg.com) 등의 것이고, 파일마다의 출처는 아래 표에 있다.
라이선스 전문: https://creativecommons.org/publicdomain/zero/1.0/

| 파일 | 팩 | 출처 | 라이선스 | 바꾼 점 |
| --- | --- | --- | --- | --- |
| `skeleton.glb` | Animated Monster Pack (Skeleton) | https://quaternius.com/packs/animatedmonster.html (내려받기: https://quaternius.itch.io/lowpoly-animated-monsters) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Running·Attack·Death)만 남김 |
| `spider.glb` | Easy Enemy Pack (Spider) | https://quaternius.com/packs/easyenemy.html (내려받기: https://quaternius.itch.io/animated-easy-enemies) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Walk·Attack·Death)만 남김 |
| `sword.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lazy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `goblin.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lumpy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `orc.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lumpy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `lumpy.glb` | 이 프로젝트 | - | 이 프로젝트의 것 | `tools/bake-lumpy.py`로 집·나무를 새로 만듦 |
| `archer.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lazy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `mage.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lazy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `priest.glb` | KayKit Character Pack: Adventurers 1.0 (뼈대만) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | 뼈대 CC0 1.0, 몸·얼굴은 이 프로젝트의 것 | `tools/bake-lazy.py`로 머리·머리카락·몸·옷을, `tools/bake-faces.py`로 표정 그림을 새로 만듦 |
| `hero-anims.glb` | KayKit Character Pack: Adventurers 1.0 (Knight의 동작) | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | CC0 1.0 | `tools/bake-lazy.py`로 쓰는 클립만 남기고 뼈 이름을 바꿈 |
| `props.glb` | KayKit Forest Nature Pack 1.0 + Medieval Hexagon Pack 1.0 + Halloween Bits 1.0, Quaternius Stylized Nature MegaKit | https://kaylousberg.itch.io/kaykit-forest , https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 , https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0 , https://quaternius.com/packs/stylizednaturemegakit.html | CC0 1.0 | `tools/bake-props.py`로 나무·바위·건물·울타리·문·성 조각(KayKit)과 꽃·버섯(Quaternius)을 골라 색 지도를 꼭짓점 색으로 굽고 면 수를 줄이고 일부 색을 바꿈 |
| `wolf.glb` | Animal Pack Vol.2 (Wolf) | https://opengameart.org/content/animated-animales-low-poly | CC0 1.0 | `tools/bake-wolf.py`로 FBX를 glb로 바꾸고 털 색·눈을 칠하고 공격·쓰러짐 동작을 만들어 더함 |
| `ground.jpg` | 4 hand painted ground textures (grass_34) + 8 handpainted style textures (hp_earth_ground) + VoxelCoreLab Watercolor Terrain Textures (Grass_03) | https://opengameart.org/content/4-hand-painted-ground-textures , https://opengameart.org/content/8-handpainted-style-textures , https://voxelcorelab.itch.io/watercolor-terrain-textures | CC0 1.0 | `tools/bake-ground.py`로 밝기만 남겨 세 채널 한 장(512px)으로 합침 |
| `beasts.glb` | 직접 만듦(합동기의 청룡·백호·주작·현무) | `tools/bake-beasts.py` | 이 프로젝트의 것 | Blender 스크립트로 빚음 |

용사의 무기·빗자루는 glb가 아니라 코드로 만든 도형 무기(`src/render/primitive-rigs.ts`)를 손 뼈에 쥐여 준 것이다.

불러올 때 재질은 게임의 툰 재질로 바꾸고(원래 색 유지) 외곽선을 붙인다(`src/render/assets.ts`).
