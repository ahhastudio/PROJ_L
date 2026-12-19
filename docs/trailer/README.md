# Lazy Hero 최종 트레일러

[미리보기](./Lazy-Hero-Trailer-Final-preview.mp4) · [고화질 영상](./Lazy-Hero-Trailer-Final.mp4) · [재편집용 소스](./Lazy-Hero-Trailer-Source.zip)

42.5초 분량의 1280×720 영상으로 초당 24프레임, 48kHz 스테레오다. 8.75초부터 빠른 풀차지와 거대 검기, 25.25초부터 손 앞뒤로 직업별 먹선이 감기는 합동기 컷인이 이어진다. 37.125초부터 4인 합동기가 마왕성에서 저항을 받다가 성문을 뚫는다.

## 파일 받기

미리보기는 일반 Git 파일이다. 고화질 MP4와 편집용 ZIP은 Git LFS로 관리한다. 이미 저장소를 복제했다면 Git LFS를 설치한 뒤 저장소 루트에서 두 파일을 받을 수 있다.

```sh
git lfs pull --include="docs/trailer/*"
```

## 다시 출력하기

소스 ZIP을 별도의 빈 폴더에 풀고 그 안의 README.md를 참고한다. 촬영 프레임과 편집 스크립트, 음원이 포함되어 있어 이전 버전은 필요 없다. Python 3, NumPy, OpenCV, FFmpeg를 설치한 뒤 압축을 푼 폴더에서 실행한다.

```sh
python3 film/final/cut.py
```

게임 실행과 빌드에는 트레일러 파일이 필요 없다.
