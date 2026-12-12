# Tira a faixa clara de "chão" sob os rolos de saco de lixo: em cada coluna, abaixo do último pixel
# colorido ou escuro do rolo, o que for claro e neutro vira transparente.
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
for f in sys.argv[1:]:
    im = Image.open(f).convert("RGBA"); a = np.asarray(im).copy()
    rgb = a[..., :3].astype(int); al = a[..., 3]
    mn = rgb.min(2); sat = rgb.max(2) - mn
    firme = (al > 128) & ((sat > 30) | (mn < 120))
    H, W = al.shape; tirados = 0
    for x in range(W):
        ys = np.where(firme[:, x])[0]
        if not len(ys): continue
        y = ys.max() + 2
        claro = (mn[y:, x] >= 165) & (sat[y:, x] <= 28)
        tirados += int((claro & (al[y:, x] > 0)).sum()); a[y:, x, 3][claro] = 0
    # ilhas soltas
    op = a[..., 3] > 40; r, n = ndi.label(op)
    if n > 1:
        t = ndi.sum(op, r, range(1, n + 1)); a[(r != int(np.argmax(t)) + 1) & op, 3] = 0
    out = Image.fromarray(a); bb = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    out.crop((max(bb[0] - 2, 0), max(bb[1] - 2, 0), min(bb[2] + 2, W), min(bb[3] + 2, H))).save(f, "WEBP", quality=88, method=6)
    print(f, tirados)
