# 3D 모델 출처와 라이선스

이 폴더의 파일은 직접 만든 `beasts.glb`를 빼고 모두 CC0 1.0 Universal(퍼블릭 도메인) 에셋이다. 나머지 glb는 Quaternius(https://quaternius.com)와 Kay Lousberg(https://www.kaylousberg.com) 등의 것이고, 파일마다의 출처는 아래 표에 있다.
라이선스 전문: https://creativecommons.org/publicdomain/zero/1.0/

| 파일 | 팩 | 출처 | 라이선스 | 바꾼 점 |
| --- | --- | --- | --- | --- |
| `skeleton.glb` | Animated Monster Pack (Skeleton) | https://quaternius.com/packs/animatedmonster.html (내려받기: https://quaternius.itch.io/lowpoly-animated-monsters) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Running·Attack·Death)만 남김 |
| `spider.glb` | Easy Enemy Pack (Spider) | https://quaternius.com/packs/easyenemy.html (내려받기: https://quaternius.itch.io/animated-easy-enemies) | CC0 1.0 | FBX를 Blender 4.0으로 glb 변환, 클립 4개(Idle·Walk·Attack·Death)만 남김 |
| `sword.glb` | Modular Character Outfits - Fantasy (Male_Peasant) + Universal Base Characters (Superhero_Male 머리·눈·눈썹, Hair_SimpleParted) | https://quaternius.com/packs/modularcharacteroutfitsfantasy.html , https://quaternius.com/packs/universalbasecharacters.html (내려받기: https://quaternius.itch.io/modular-character-outfits-fantasy , https://quaternius.itch.io/universal-base-characters) | CC0 1.0 | Blender 4.0으로 옷+머리를 한 뼈대에 합침, 옷 면 수 줄임, 기본색 텍스처만 256/512px JPEG로(옷은 흑백으로 바꿔 실행 중 직업 색을 곱함) |
| `archer.glb` | Modular Character Outfits - Fantasy (Female_Ranger) + Universal Base Characters (Superhero_Female 머리) | 위와 같음 | CC0 1.0 | 위와 같음 |
| `mage.glb` | Modular Character Outfits - Fantasy (Male_Ranger) + Universal Base Characters (Superhero_Male 머리, Hair_Beard) | 위와 같음 | CC0 1.0 | 위와 같음 |
| `priest.glb` | Modular Character Outfits - Fantasy (Female_Peasant) + Universal Base Characters (Superhero_Female 머리, Hair_Long) | 위와 같음 | CC0 1.0 | 위와 같음 |
| `hero-anims.glb` | Universal Animation Library (Standard) | https://quaternius.com/packs/universalanimationlibrary.html (내려받기: https://quaternius.itch.io/universal-animation-library) | CC0 1.0 | 메시를 빼고 클립 16개만 남김, root·pelvis 말고는 뼈 이동·크기 트랙을 뺌(각 캐릭터의 비례 유지), 15fps로 줄이고 손가락은 클립 첫 자세로 고정, 쉬는 자세와 같은 고정 트랙은 뺌 |
| `props.glb` | KayKit Forest Nature Pack 1.0 + Medieval Hexagon Pack 1.0 + Halloween Bits 1.0, Quaternius Stylized Nature MegaKit | https://kaylousberg.itch.io/kaykit-forest , https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 , https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0 , https://quaternius.com/packs/stylizednaturemegakit.html | CC0 1.0 | `tools/bake-props.py`로 나무·바위·건물·울타리·문·성 조각(KayKit)과 꽃·버섯(Quaternius)을 골라 색 지도를 꼭짓점 색으로 굽고 면 수를 줄이고 일부 색을 바꿈 |
| `wolf.glb` | Animal Pack Vol.2 (Wolf) | https://opengameart.org/content/animated-animales-low-poly | CC0 1.0 | `tools/bake-wolf.py`로 FBX를 glb로 바꾸고 털 색·눈을 칠하고 공격·쓰러짐 동작을 만들어 더함 |
| `ground.jpg` | 4 hand painted ground textures (grass_34) + 8 handpainted style textures (hp_earth_ground) + VoxelCoreLab Watercolor Terrain Textures (Grass_03) | https://opengameart.org/content/4-hand-painted-ground-textures , https://opengameart.org/content/8-handpainted-style-textures , https://voxelcorelab.itch.io/watercolor-terrain-textures | CC0 1.0 | `tools/bake-ground.py`로 밝기만 남겨 세 채널 한 장(512px)으로 합침 |
| `beasts.glb` | 직접 만듦(합동기의 청룡·백호·주작·현무) | `tools/bake-beasts.py` | 이 프로젝트의 것 | Blender 스크립트로 빚음 |

용사의 무기·빗자루는 glb가 아니라 코드로 만든 도형 무기(`src/render/primitive-rigs.ts`)를 손 뼈에 쥐여 준 것이다.

불러올 때 재질은 게임의 툰 재질로 바꾸고(원래 색 유지) 외곽선을 붙인다(`src/render/assets.ts`).
