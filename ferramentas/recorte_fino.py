#!/usr/bin/env python3
"""Recorte fino das fotos de produto (substitui recorte.py, recorte_grabcut.py e acabamento.py).

Trabalha na foto original de estúdio, em resolução cheia, em quatro passos:
  1. Máscara por rede neural (IS-Net), primeiro numa cópia pequena da foto inteira para achar o produto, depois só no
     recorte em volta dele, para a rede ver o produto grande.
  2. Borda refinada com filtro guiado pela própria foto (o contorno segue o desenho real da embalagem, inclusive
     alças vazadas, anel da tampa e plástico transparente).
  3. Descontaminação da borda: tira o branco do estúdio que fica misturado nos pixels semitransparentes do contorno
     (é o que vira "auréola" branca quando a foto vai para um fundo colorido).
  4. Redução para o tamanho do site com alfa pré-multiplicado (sem franja escura ou clara) e gravação em WebP.

Ajustes por foto ficam em AJUSTES (ex.: tirar a sombra do chão, preencher um ponto que a rede vazou).

Uso:
  python3 ferramentas/recorte_fino.py --todos <pasta>           refaz todas as fotos de data/recortes.json
                                                                (originais do Drive salvos como <pasta>/<nome>.jpg)
  python3 ferramentas/recorte_fino.py --todos <pasta> nome ...  só as citadas
  python3 ferramentas/recorte_fino.py <origem.jpg> <destino.webp> [--altura 960] [--ajuste '{"furos": [[x, y]]}']
Ajustes (data/recortes.json): "furos" = ponto (fração do recorte) dentro de um vão que a rede fechou, com tolerância
de cor opcional; "realce" = segunda passada para plástico transparente que a rede perdeu (ombro dos galões);
"fechar" = produto sem vão (saco de lixo): preenche todo buraco que a rede abriu por dentro.
Modelo (não vai no repositório, 178 MB): ~/modelos/isnet.onnx = isnet-general-use.onnx do pacote rembg
(github.com/danielgatis/rembg/releases/tag/v0.0.0). A variável MODELOS muda a pasta. (O BiRefNet foi testado e precisa
de mais de 6 GB de memória; o IS-Net com o acabamento abaixo deu o resultado conferido foto a foto.)
"""
import os, sys, json, argparse
import numpy as np
import cv2
import onnxruntime as ort

MODELOS = os.environ.get("MODELOS", os.path.expanduser("~/modelos"))
_sess = {}


def sessao(nome):
    if nome not in _sess:
        op = ort.SessionOptions(); op.intra_op_num_threads = 2
        op.enable_cpu_mem_arena = False; op.enable_mem_pattern = False
        op.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
        _sess[nome] = ort.InferenceSession(os.path.join(MODELOS, nome + ".onnx"), op, providers=["CPUExecutionProvider"])
    return _sess[nome]


def rede(rgb, nome="isnet", tam=None):  # nome: arquivo .onnx em MODELOS
    """Probabilidade de ser produto (0..1), no tamanho tam (largura, altura) ou no de rgb."""
    h, w = rgb.shape[:2]
    if tam: w, h = tam
    x = cv2.resize(rgb, (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    if nome == "isnet":
        x = (x - 0.5) / 1.0
    else:
        x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    x = x.transpose(2, 0, 1)[None].astype(np.float32)
    s = sessao(nome)
    y = s.run(None, {s.get_inputs()[0].name: x})[0][0, 0]
    if nome != "isnet":
        y = 1 / (1 + np.exp(-y))
    else:
        y = (y - y.min()) / max(1e-6, y.max() - y.min())
    return np.clip(cv2.resize(y.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC), 0, 1)


def caixa(m, lim=0.5):
    ys, xs = np.where(m > lim)
    return xs.min(), ys.min(), xs.max(), ys.max()


def fundo_estimado(rgb, alfa):
    """Cor do fundo do estúdio atrás de cada pixel, espalhada a partir do que é fundo certo (alfa ~ 0)."""
    f = (alfa < 0.02).astype(np.float32)
    k = 41
    num = cv2.blur(rgb.astype(np.float32) * f[..., None], (k, k))
    den = cv2.blur(f, (k, k))[..., None]
    b = np.where(den > 1e-3, num / np.maximum(den, 1e-3), np.nan)
    # onde não alcançou (dentro do produto), usa a média do fundo
    media = rgb[alfa < 0.02].reshape(-1, 3).mean(0) if (alfa < 0.02).any() else np.array([250, 250, 250])
    b = np.where(np.isnan(b), media, b)
    return b.astype(np.float32)


def recortar(origem, altura=960, ajuste=None, debug=None):
    bgr = cv2.imread(origem, cv2.IMREAD_COLOR)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    H, W = rgb.shape[:2]
    # 1) onde está o produto (numa cópia pequena da foto)
    f0 = 1024 / max(H, W)
    peq = cv2.resize(rgb, (round(W * f0), round(H * f0)), interpolation=cv2.INTER_AREA)
    p0 = rede(peq)
    x0, y0, x1, y1 = [int(v / f0) for v in caixa(p0, 0.3)]
    mx, my = int((x1 - x0) * 0.08) + 20, int((y1 - y0) * 0.05) + 20
    X0, Y0, X1, Y1 = max(0, x0 - mx), max(0, y0 - my), min(W, x1 + mx), min(H, y1 + my)
    roi = rgb[Y0:Y1, X0:X1]
    # 2) máscara fina no recorte (rede vê o produto grande), já no tamanho de trabalho (2,2x a altura final)
    escala = min(1.0, (altura * 2.2) / max(roi.shape[:2]))
    wr = cv2.resize(roi, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA) if escala < 1 else roi.copy()
    del rgb
    tam = (wr.shape[1], wr.shape[0])
    pw = rede(wr, "isnet", tam)
    qw = pw
    aj = ajuste or {}
    if aj.get("realce"):
        # plástico transparente sobre o branco do estúdio some para a rede: uma segunda passada numa cópia com o
        # quase-branco escurecido (gama forte + contraste local) enxerga o contorno do ombro e do gargalo
        x = np.power(wr.astype(np.float32) / 255.0, 6) * 255
        lab = cv2.cvtColor(x.astype(np.uint8), cv2.COLOR_RGB2LAB)
        lab[..., 0] = cv2.createCLAHE(3.0, (8, 8)).apply(lab[..., 0])
        qw = rede(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB), "isnet", tam)
        pw = np.maximum(pw, qw)
    # 3) borda guiada pela foto e endurecida: a rede dá a forma, a foto dá o desenho exato do contorno
    guia = wr.astype(np.float32) / 255.0
    g = cv2.ximgproc.guidedFilter(guia, pw.astype(np.float32), aj.get("raio", 5), aj.get("eps", 1e-3))
    lo, hi = aj.get("duro", (0.32, 0.68))
    t = np.clip((g - lo) / (hi - lo), 0, 1)
    a = t * t * (3 - 2 * t)
    nucleo = cv2.erode((pw > 0.5).astype(np.uint8), np.ones((9, 9), np.uint8))
    a[nucleo > 0] = 1.0
    # só o maior pedaço (e pedaços grandes perto dele): some poeira e sombra solta
    n, rot, st, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8), 8)
    if n > 2:
        maior = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
        manter = {maior} | {i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > 0.02 * st[maior, cv2.CC_STAT_AREA]}
        solto = ~np.isin(rot, list(manter)) & (rot > 0)
        perto = cv2.dilate(np.isin(rot, list(manter)).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
        a[solto & ~perto] = 0
    # 4) corta no produto (com folga) antes do acabamento
    ys, xs = np.where(a > 0.01)
    pad = 3
    c0, r0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
    c1, r1 = min(a.shape[1], xs.max() + 1 + pad), min(a.shape[0], ys.max() + 1 + pad)
    a = a[r0:r1, c0:c1].copy(); wr = wr[r0:r1, c0:c1].copy()
    if ajuste:
        a = aplicar_ajuste(a, wr, ajuste)
    # "fechar": produto sem vão nenhum (ex.: saco de lixo), então todo buraco que a rede deixou dentro dele é erro
    # (rótulo branco confundido com o fundo branco): preenche tudo o que não se liga ao lado de fora
    if aj.get("fechar"):
        fora = (a <= 0.5).astype(np.uint8)
        borda = np.zeros((fora.shape[0] + 2, fora.shape[1] + 2), np.uint8)
        cv2.floodFill(fora.copy(), borda, (0, 0), 0, 0, 0, cv2.FLOODFILL_MASK_ONLY | 8 | (255 << 8))
        solido = (borda[1:-1, 1:-1] == 0).astype(np.uint8)      # tudo o que não é fundo ligado ao lado de fora
        dentro = cv2.erode(solido, np.ones((9, 9), np.uint8)) > 0  # longe do contorno de fora: opaco de vez
        a[dentro] = 1.0
    # vãos (alça vazada, anel da tampa) que a rede fechou: um ponto dentro de cada um, em fração do recorte
    for semente in aj.get("furos", []):
        a = abrir_furo(a, wr, semente)
    # 5) descontaminação: cor real do produto na borda semitransparente
    B = fundo_estimado(wr, a)
    I = wr.astype(np.float32)
    al = a[..., None]
    F = np.where(al > 0.02, (I - (1 - al) * B) / np.maximum(al, 0.02), I)
    F = np.clip(F, 0, 255)
    borda = (a > 0.02) & (a < 0.98)
    Fu = I.copy(); Fu[borda] = F[borda]
    # 6) reduz para o tamanho do site com alfa pré-multiplicado
    alt, larg = a.shape
    s = min(altura / alt, 1.0) if alt >= larg else min(altura / larg, 1.0)
    ow, oh = max(1, round(larg * s)), max(1, round(alt * s))
    pm = Fu * a[..., None]
    pm = cv2.resize(pm, (ow, oh), interpolation=cv2.INTER_AREA)
    ao = cv2.resize(a, (ow, oh), interpolation=cv2.INTER_AREA)
    rgbo = np.where(ao[..., None] > 1e-3, pm / np.maximum(ao[..., None], 1e-3), 0)
    out = np.dstack([np.clip(rgbo, 0, 255), np.clip(ao * 255, 0, 255)]).round().astype(np.uint8)
    if debug is not None:
        debug.update(dict(roi=(X0, Y0, X1, Y1), escala=escala, p=pw, q=qw))
    return out


def abrir_furo(a, wr, semente):
    """Deixa transparente o vão claro ligado ao ponto (fx, fy[, tolerância]): fundo visto através da embalagem."""
    H, W = a.shape
    fx, fy = semente[0], semente[1]
    tol = semente[2] if len(semente) > 2 else 12
    x, y = int(fx * W), int(fy * H)
    img = cv2.GaussianBlur(wr, (5, 5), 0)
    m = np.zeros((H + 2, W + 2), np.uint8)
    cv2.floodFill(img.copy(), m, (x, y), (0, 0, 0), (tol,) * 3, (tol,) * 3, cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | 8 | (255 << 8))
    furo = m[1:-1, 1:-1] > 0
    if furo.sum() > 0.25 * a.size:  # vazou para o fundo todo: ignora
        print("aviso: furo ignorado (vazou)", semente, file=sys.stderr); return a
    furo = cv2.dilate(furo.astype(np.uint8), np.ones((3, 3), np.uint8))
    suave = cv2.GaussianBlur(furo.astype(np.float32), (0, 0), 1.2)
    return a * (1 - np.clip(suave, 0, 1))


def aplicar_ajuste(a, wr, aj):
    H, W = a.shape
    # tira sombra de chão: abaixo de uma fração da altura do produto, só fica o que a rede vê com muita certeza
    if aj.get("chao"):
        ys = np.where((a > 0.5).any(1))[0]
        y0, y1 = ys[0], ys[-1]
        base = int(y1 - aj["chao"] * (y1 - y0))
        a[base:] = np.where(a[base:] > 0.85, a[base:], 0)
    # retângulos (frações) a zerar ou a encher
    for r in aj.get("zerar", []):
        a[int(r[1] * H):int(r[3] * H), int(r[0] * W):int(r[2] * W)] = 0
    for r in aj.get("encher", []):
        a[int(r[1] * H):int(r[3] * H), int(r[0] * W):int(r[2] * W)] = 1
    return a


def salvar_webp(rgba, destino, q=86):
    from PIL import Image
    Image.fromarray(rgba, "RGBA").save(destino, "WEBP", quality=q, alpha_quality=100, method=6)


def todos(pasta, so=None):
    """Refaz todas as fotos de data/recortes.json a partir de <pasta>/<nome>.jpg e atualiza data/fotos.json."""
    import shutil
    from PIL import Image
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg = json.load(open(os.path.join(raiz, "data", "recortes.json"), encoding="utf-8"))
    img = os.path.join(raiz, "assets", "img")
    for nome, d in cfg["fotos"].items():
        if so and nome not in so: continue
        out = recortar(os.path.join(pasta, nome + ".jpg"), d.get("altura", 960), d.get("ajuste"))
        salvar_webp(out, os.path.join(img, nome + ".webp"))
        print(nome, out.shape[1], out.shape[0], flush=True)
    for nome, de in cfg["copias"].items():
        shutil.copyfile(os.path.join(img, de + ".webp"), os.path.join(img, nome + ".webp"))
    tam = {}
    for f in sorted(os.listdir(img)):
        if f.endswith(".webp"):
            with Image.open(os.path.join(img, f)) as im: tam[f[:-5]] = [im.width, im.height]
    json.dump(tam, open(os.path.join(raiz, "data", "fotos.json"), "w"), ensure_ascii=False)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--todos":
        todos(sys.argv[2], set(sys.argv[3:]) or None); sys.exit()
    ap = argparse.ArgumentParser()
    ap.add_argument("origem"); ap.add_argument("destino")
    ap.add_argument("--altura", type=int, default=960)
    ap.add_argument("--ajuste", default="{}")
    a = ap.parse_args()
    out = recortar(a.origem, a.altura, json.loads(a.ajuste) or None)
    salvar_webp(out, a.destino)
    print(a.destino, out.shape[1], out.shape[0])
