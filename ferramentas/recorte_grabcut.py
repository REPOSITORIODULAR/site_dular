# Recorte 2: GrabCut (OpenCV) iniciado pelo recorte clássico, com opção de casco simétrico para frascos.
import sys, numpy as np, cv2
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

def mascara_classica(a, fz=0.06):
    mn, mx = a.min(2).astype(int), a.max(2).astype(int)
    claro = (mn >= 255 * (1 - fz)) & ((mx - mn) < 22)
    rot, n = ndi.label(claro)
    borda = np.unique(np.concatenate([rot[0], rot[-1], rot[:, 0], rot[:, -1]]))
    fora = np.isin(rot, borda[borda > 0])
    # vãos fechados de branco de estúdio (alças): grandes, brancos e lisos contam como fundo
    puro = (mn >= 244) & ((mx - mn) <= 12) & ~fora
    rp, npuro = ndi.label(puro)
    for i in range(1, npuro + 1):
        z = rp == i
        if z.sum() > 0.0008 * z.size: fora |= z
    return ~fora

def recortar(origem, destino, simetrico=False, reducao=2, alt=900, iter_gc=5):
    im = Image.open(origem).convert("RGB")
    im = im.resize((im.width // reducao, im.height // reducao), Image.LANCZOS)
    a = np.asarray(im)
    H, W = a.shape[:2]
    suj = mascara_classica(a)
    r2, n2 = ndi.label(suj)
    tam = ndi.sum(suj, r2, range(1, n2 + 1))
    suj = np.isin(r2, [i + 1 for i, t in enumerate(tam) if t > 0.002 * suj.size])
    ys, xs = np.where(suj)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    # GrabCut: fundo certo fora da caixa; dentro, provável primeiro plano onde a máscara clássica marcou
    m = np.full((H, W), cv2.GC_BGD, np.uint8)
    m[max(0, y0 - 8):y1 + 9, max(0, x0 - 8):x1 + 9] = cv2.GC_PR_BGD
    m[suj] = cv2.GC_PR_FGD
    nucleo = ndi.binary_erosion(suj, iterations=12)
    m[nucleo] = cv2.GC_FGD
    # branco de estúdio puro em área grande (fundo e vãos de alça) é fundo certo
    mn_a = a.min(2).astype(int); sat_a = a.max(2).astype(int) - mn_a
    branco = (mn_a >= 250) & (sat_a <= 6)
    rb0, nb0 = ndi.label(branco)
    if nb0:
        tam0 = ndi.sum(branco, rb0, range(1, nb0 + 1))
        m[np.isin(rb0, [i + 1 for i, t in enumerate(tam0) if t > 0.0008 * branco.size])] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(a, cv2.COLOR_RGB2BGR), m, None, bgd, fgd, iter_gc, cv2.GC_INIT_WITH_MASK)
    fg = (m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)
    # buracos: os de branco de estúdio (vão de alça) ficam transparentes; os demais são preenchidos
    buracos = ndi.binary_fill_holes(fg) & ~fg
    rb, nb = ndi.label(buracos)
    mn_ = a.min(2).astype(int); sat_ = a.max(2).astype(int) - mn_
    for i in range(1, nb + 1):
        z = rb == i
        if z.sum() > 200 and (mn_[z] >= 232).mean() > 0.85 and (sat_[z] <= 24).mean() > 0.85: continue
        fg |= z
    r3, n3 = ndi.label(fg)
    if n3 > 1:
        tam = ndi.sum(fg, r3, range(1, n3 + 1)); fg = r3 == (int(np.argmax(tam)) + 1)
    if simetrico:
        # frasco simétrico: cada linha ganha a maior meia-largura dos dois lados em torno do eixo do rótulo
        L = np.full(H, -1); R = np.full(H, -1)
        for y in range(H):
            xs = np.where(fg[y])[0]
            if len(xs): L[y], R[y] = xs[0], xs[-1]
        ok = L >= 0
        meio = (L[ok] + R[ok]) / 2
        yy = np.where(ok)[0]
        corpo = (yy > yy.min() + 0.35 * (yy.max() - yy.min()))
        c = np.median(meio[corpo])
        for y in yy:
            meia = max(c - L[y], R[y] - c)
            fg[y, int(round(c - meia)):int(round(c + meia)) + 1] = True
    alfa = Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.9))
    out = im.convert("RGBA"); out.putalpha(alfa)
    out = out.crop(out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())
    pad = Image.new("RGBA", (out.width + 4, out.height + 4), (0, 0, 0, 0)); pad.paste(out, (2, 2)); out = pad
    if out.height > alt: out = out.resize((round(out.width * alt / out.height), alt), Image.LANCZOS)
    if out.width > 900: out = out.resize((900, round(out.height * 900 / out.width)), Image.LANCZOS)
    out.save(destino, "WEBP", quality=88, method=6)
    return out.size

if __name__ == "__main__":
    print(recortar(sys.argv[1], sys.argv[2], sys.argv[3] == "1"))
