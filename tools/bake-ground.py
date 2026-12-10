# 땅 무늬(CC0 그림 셋)를 한 장으로: 밝기만, 평균 0.5로. R=풀, G=흙, B=큰 얼룩. 쓸 때 ×2로 곱하면 구역 색이 그대로 남는다.
# python3 tools/bake-ground.py <풀.png> <흙.png> <얼룩.png> public/assets/ground.jpg
import sys
import numpy as np
from PIL import Image, ImageFilter

S = 512


def blur_wrap(a, r):
    im = Image.fromarray(np.uint8(np.clip(np.tile(a, (3, 3)), 0, 255))).filter(ImageFilter.GaussianBlur(r))
    n = a.shape[0]
    return np.asarray(im, float)[n:2 * n, n:2 * n]


def seamless(a):
    # 이음매가 있는 그림: 반 칸 옮긴 것과 가장자리에서 섞는다
    n = a.shape[0]
    d = np.abs(np.linspace(-1, 1, n))
    w = np.clip((np.maximum(d[:, None], d[None, :]) - 0.55) / 0.35, 0, 1)
    w = w * w * (3 - 2 * w)
    return a * (1 - w) + np.roll(a, (n // 2, n // 2), (0, 1)) * w


def load(f, fix):
    a = np.asarray(Image.open(f).convert('L').resize((S, S), Image.LANCZOS), float)
    return seamless(a) if fix else a


def flat(a, contrast, high):
    if high: a = a - blur_wrap(a, high) + a.mean()      # 큰 얼룩을 빼 반복이 눈에 안 띄게
    a = np.clip((a - a.mean()) / a.std(), -2.5, 2.5)
    return np.clip(127.5 + (a - a.mean()) * contrast * 255, 0, 255)


grass, earth, blot, out = sys.argv[1:5]
rgb = np.stack([flat(load(grass, False), 0.05, 60), flat(load(earth, False), 0.05, 60), flat(load(blot, True), 0.045, 0)], -1)
print('평균', rgb.mean((0, 1)).round(1), '편차', rgb.std((0, 1)).round(1))
Image.fromarray(np.uint8(rgb)).save(out, quality=82, subsampling=0)
