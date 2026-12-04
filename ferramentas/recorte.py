# Recorte de foto de produto em fundo branco de estúdio.
# Remove o branco ligado à borda e depois refaz o contorno linha a linha,
# para não perder partes transparentes (gargalos, alças) que se confundem com o fundo.
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

def recortar(origem, destino, fz=0.09, colorido=True, furos=False, alt=900):
    im = Image.open(origem).convert("RGB")
    if im.width > 2000: im = im.resize((im.width // 4, im.height // 4), Image.LANCZOS)
    a = np.asarray(im).astype(np.int16)
    mn, mx = a.min(2), a.max(2)
    claro = (mn >= 255 * (1 - fz)) & ((mx - mn) < 22)
    rot, n = ndi.label(claro)
    borda = np.unique(np.concatenate([rot[0], rot[-1], rot[:, 0], rot[:, -1]]))
    fora = np.isin(rot, borda[borda > 0])
    suj = ~fora
    # só os componentes grandes contam como produto
    r2, n2 = ndi.label(suj)
    tam = ndi.sum(suj, r2, range(1, n2 + 1))
    suj = np.isin(r2, [i + 1 for i, t in enumerate(tam) if t > 0.002 * suj.size])
    H, W = suj.shape
    ys = np.where(suj.any(1))[0]
    y0, y1 = ys[0], ys[-1]
    if colorido:  # tira a sombra do chão: na base só vale pixel com cor ou escuro
        base = int(y1 - 0.06 * (y1 - y0))
        cor = ((mx - mn) > 26) | (mx < 150)
        suj[base:] &= cor[base:]
        ys = np.where(suj.any(1))[0]; y0, y1 = ys[0], ys[-1]
    L = np.full(H, np.nan); R = np.full(H, np.nan)
    for y in range(y0, y1 + 1):
        xs = np.where(suj[y])[0]
        if len(xs): L[y], R[y] = xs[0], xs[-1]
    idx = np.arange(H); ok = ~np.isnan(L)
    L = np.interp(idx, idx[ok], L[ok]); R = np.interp(idx, idx[ok], R[ok])
    # linhas em que o fundo "comeu" a lateral: usa a largura das vizinhas quando a diferença é brusca
    Lm = ndi.median_filter(L, 9, mode="nearest"); Rm = ndi.median_filter(R, 9, mode="nearest")
    L = np.minimum(L, Lm); R = np.maximum(R, Rm)
    casco = np.zeros_like(suj)
    for y in range(y0, y1 + 1): casco[y, int(L[y]):int(R[y]) + 1] = True
    # buracos de verdade (alças): branco puro, uniforme e fechado
    puro = (mn >= 249) & ~fora & casco
    r3, n3 = ndi.label(puro)
    for i in (range(1, n3 + 1) if furos else []):
        m = r3 == i; t = m.sum()
        if t > 0.004 * suj.size and a[m].std() < 2.2: casco[m] = False
    # alças laterais vazadas que o casco fechou: branco puro ligado ao lado de fora dentro do casco
    alfa = Image.fromarray((casco * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert("RGBA"); out.putalpha(alfa)
    out = out.crop(out.getbbox() if False else (int(L[y0:y1+1].min()) - 2, y0 - 2, int(R[y0:y1+1].max()) + 3, y1 + 3))
    if out.height > alt: out = out.resize((round(out.width * alt / out.height), alt), Image.LANCZOS)
    out.save(destino, "WEBP", quality=86, method=6)
    return out.size

if __name__ == "__main__":
    print(recortar(sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4] == "1", sys.argv[5] == "1"))
