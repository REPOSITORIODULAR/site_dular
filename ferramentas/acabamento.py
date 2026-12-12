#!/usr/bin/env python3
"""Acabamento dos recortes das fotos de produto (assets/img/*.webp).

O recorte (ferramentas/recorte.py) tira o fundo branco de estúdio que encosta na borda da foto. Sobram três defeitos
que este acabamento corrige:
  1. vãos fechados, onde o fundo aparece por dentro da embalagem (a alça de anel na tampa dos galões de 5 L, o vão da
     alça das bombonas): continuam brancos, porque não encostam na borda;
  2. franja branca fina em volta de um vão já aberto;
  3. sombra do chão debaixo da base, que vira uma faixa clara quando o produto vai para um fundo colorido.

Os vãos são marcados à mão em FUROS (um ponto dentro de cada vão, em fração da largura e da altura), porque branco de
rótulo e de tampa também é branco: só a pessoa que olha a foto sabe o que é fundo. Franja e sombra saem sozinhas.

Uso:  python3 ferramentas/acabamento.py                    confere tudo e grava o resultado em /tmp/acabamento (não mexe no site)
      python3 ferramentas/acabamento.py --aplicar          grava em assets/img e atualiza data/fotos.json
      python3 ferramentas/acabamento.py limpa-tudo ...     só as fotos citadas
Cada foto passa pelo acabamento uma vez só: data/acabamento.json guarda a assinatura do arquivo já acabado, e a foto
só volta a ser tratada se o arquivo mudar (foto nova ou recorte refeito). Sem isso, cada rodada comeria mais um pouco
da borda, porque o arquivo regravado nunca é idêntico ao anterior.
"""
import hashlib, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(RAIZ, "assets", "img")
SAIDA = "/tmp/acabamento"

# Um ponto dentro de cada vão que deve ficar transparente: (fração da largura, fração da altura).
FUROS = {
    "limpa-tudo": [(0.33, 0.07), (0.69, 0.07)],
    "detergente-lava-loucas": [(0.33, 0.07), (0.69, 0.06)],
    "agua-sanitaria-2l": [(0.74, 0.28)],
    "agua-sanitaria-5l": [(0.62, 0.04)],
    "super-cloro-5l": [(0.60, 0.04)],
    "amaciante-carinho": [(0.743, 0.30, 240)],
    "super-cloro-2l": [(0.722, 0.28)],
}
# A mesma foto foi recortada duas vezes (uma para o produto, outra para o tamanho de 2 L) e um dos recortes saiu melhor:
# o arquivo da esquerda passa a ser uma cópia do da direita, já com o acabamento.
COPIAS = {
    "sabonete-liquido-neutro": "sabonete-liquido-neutro-2l",          # o recorte antigo perdeu o canto de baixo e um pedaço do rótulo
    "sabonete-liquido-erva-doce": "sabonete-liquido-erva-doce-2l",    # o recorte antigo perdeu metade da tampa branca
    "amaciante-concentrado": "amaciante-concentrado-sublime",         # foto principal do Concentrado = versão Sublime (estúdio, 11/12)
}
# Fotos em que a base não deve ser mexida (a conferência visual mostrou que não há sombra a tirar).
SEM_BASE = set()


def brancos(rgb):
    mn, mx = rgb.min(2), rgb.max(2)
    return mn, mx - mn


def abrir_furos(a, sementes):
    """Deixa transparente o branco de fundo ligado a cada ponto marcado, com a franja em volta."""
    H, W = a.shape[:2]
    mn, sat = brancos(a[..., :3].astype(np.int16))
    opaco = a[..., 3] > 40
    # branco de estúdio: mais claro e mais liso que frasco, tampa ou rótulo brancos.
    # Um ponto pode trazer um terceiro valor, o branco mínimo, para vãos vistos atrás de sombra leve (ex.: alça do frasco de 2 L).
    rotulos = {}
    def rotular(lim):
        if lim not in rotulos: rotulos[lim] = ndi.label(opaco & (mn >= lim) & (sat <= 9))[0]
        return rotulos[lim]
    colorido = opaco & ((sat >= 60) | (mn <= 120))
    perto_cor = ndi.binary_dilation(colorido, iterations=3)
    claro = opaco & (mn >= 196) & (sat <= 34)
    abertos = 0
    for semente in sementes:
        fx, fy = semente[0], semente[1]
        rot = rotular(semente[2] if len(semente) > 2 else 248)
        x, y = int(fx * W), int(fy * H)
        # o ponto pode cair num pixel já transparente ou colorido: procura o branco de fundo mais próximo, a até 12 px
        alvo = 0
        for raio in range(0, 13):
            jan = rot[max(0, y - raio):y + raio + 1, max(0, x - raio):x + raio + 1]
            ids = jan[jan > 0]
            if ids.size:
                alvo = int(np.bincount(ids).argmax()); break
        if not alvo: continue
        m = rot == alvo
        if m.sum() > 0.06 * H * W: continue          # grande demais para ser um vão: não mexe
        # a franja: 1 px em volta sempre (é a mistura do fundo com a borda); mais 2 px só onde a borda é de plástico colorido
        cres = m | (ndi.binary_dilation(m) & claro)
        for _ in range(2): cres |= ndi.binary_dilation(cres) & (claro | (opaco & (mn >= 150))) & perto_cor
        a[cres, 3] = 0; abertos += int(cres.sum())
        suavizar(a, cres)
    return abertos


def suavizar(a, tirado):
    """Amacia a borda nova: os pixels colados no que saiu ficam meio transparentes, para o contorno não serrilhar."""
    perto = ndi.gaussian_filter(tirado.astype(np.float32), 0.8)
    borda = (a[..., 3] > 0) & ndi.binary_dilation(tirado) & ~tirado
    alfa = a[..., 3].astype(np.float32)
    alfa[borda] = np.minimum(alfa[borda], 255 * (1 - 0.9 * perto[borda]))
    a[..., 3] = np.clip(alfa, 0, 255).astype(np.uint8)


def tirar_franjas(a):
    """Tira o fio claro que sobra entre o plástico colorido e um vão já transparente."""
    mn, sat = brancos(a[..., :3].astype(np.int16))
    opaco = a[..., 3] > 40
    claro = opaco & (((mn >= 214) & (sat <= 26)) | (mn >= 178))        # branco, ou a mistura do branco com a cor do plástico
    grosso = ndi.binary_opening(claro, structure=np.ones((5, 5), bool))
    fino = claro & ~ndi.binary_dilation(grosso, iterations=2)
    colorido = opaco & (mn <= 110)
    perto_cor = ndi.binary_dilation(colorido, iterations=3)
    perto_fora = ndi.binary_dilation(~opaco, iterations=2)
    franja = fino & perto_cor & perto_fora
    # só conta como franja o que forma um fio (vários pixels seguidos), não um ponto de brilho isolado
    rot, n = ndi.label(franja, structure=np.ones((3, 3)))
    if not n: return 0
    tam = ndi.sum(franja, rot, range(1, n + 1))
    fio = np.isin(rot, [i + 1 for i, t in enumerate(tam) if t >= 6])
    if not fio.any(): return 0
    a[fio, 3] = 0
    suavizar(a, fio)
    return int(fio.sum())


def limpar_vaos(a):
    """Dentro de um vão já aberto (alça de anel, alça do frasco), tira os restos de branco grudados na borda de dentro."""
    mn, sat = brancos(a[..., :3].astype(np.int16))
    opaco = a[..., 3] > 40
    rot, n = ndi.label(~opaco)
    if n < 2: return 0
    borda = np.unique(np.concatenate([rot[0], rot[-1], rot[:, 0], rot[:, -1]]))
    tam = ndi.sum(~opaco, rot, range(1, n + 1))
    vaos = np.isin(rot, [i + 1 for i, t in enumerate(tam) if t >= 120 and (i + 1) not in borda])
    if not vaos.any(): return 0
    # só vale onde a borda do vão é de plástico colorido: num frasco branco, o branco em volta do vão é o próprio frasco
    colorido = opaco & ((sat >= 60) | (mn <= 110))
    perto_cor = ndi.binary_dilation(colorido, iterations=4)
    branco = opaco & (mn >= 215) & (sat <= 30) & perto_cor
    mistura = opaco & (mn >= 178) & perto_cor
    cres = vaos | (ndi.binary_dilation(vaos) & (branco | mistura))
    for _ in range(3): cres |= ndi.binary_dilation(cres) & branco
    tirar = cres & opaco
    if tirar.sum() < 4: return 0
    a[tirar, 3] = 0
    suavizar(a, tirar)
    return int(tirar.sum())


def tirar_sombra(a):
    """Tira a sombra do chão debaixo da base: uma mancha cinza, sem cor nenhuma, que clareia e afina para baixo."""
    H, W = a.shape[:2]
    rgb = a[..., :3].astype(np.int16)
    mn, sat = brancos(rgb)
    opaco = a[..., 3] > 40
    y0 = int(H * 0.90)
    linhas = []
    for y in range(y0, H):
        m = opaco[y]
        if not m.any(): linhas.append(None); continue
        xs = np.where(m)[0]
        linhas.append((float(mn[y][m].mean()), float(sat[y][m].mean()), int(xs[0]), int(xs[-1])))
    # de baixo para cima: enquanto a linha for cinza puro (sem cor nenhuma) e clara, é sombra; a primeira linha com cor é a base
    corte = H
    for k in range(len(linhas) - 1, -1, -1):
        cur = linhas[k]
        if cur is None or (cur[1] <= 3.3 and cur[0] >= 150): corte = y0 + k
        else: break
    tirados = 0
    if 5 <= H - corte <= 0.08 * H:
        tirados += int(opaco[corte:].sum()); a[corte:, :, 3] = 0
        opaco = a[..., 3] > 40
    # sombra nos cantos da base: cinza puro que sobe a partir do chão (o frasco, mesmo branco, tem alguma cor).
    # Só vale quando já saiu uma mancha de sombra embaixo: é dela que a sombra dos cantos continua.
    faixa = np.zeros_like(opaco); faixa[int(H * 0.86):] = True
    cinza = opaco & faixa & (sat <= 3) & (mn >= 200)
    if tirados and cinza.any():
        chao = np.zeros_like(opaco); chao[corte:] = True
        rot, n = ndi.label(cinza | chao)
        ids = np.unique(rot[chao]); ids = ids[ids > 0]
        canto = np.isin(rot, ids) & cinza
        if 12 <= canto.sum() <= 0.05 * H * W:
            a[canto, 3] = 0; tirados += int(canto.sum())
            suavizar(a, canto)
            opaco = a[..., 3] > 40
    # últimas linhas mais largas que a base logo acima: é um fio de sombra, não o frasco
    ys = np.where(opaco.any(1))[0]
    if len(ys) > 40:
        fim = ys[-1]
        ref = [(np.where(opaco[y])[0][0], np.where(opaco[y])[0][-1]) for y in range(fim - 16, fim - 6) if opaco[y].any()]
        if ref:
            Lr = int(np.median([r[0] for r in ref])); Rr = int(np.median([r[1] for r in ref]))
            for y in range(fim - 5, fim + 1):
                xs = np.where(opaco[y])[0]
                if len(xs) and (xs[0] < Lr - 3 or xs[-1] > Rr + 3):
                    fora = np.zeros(W, bool); fora[:max(Lr - 1, 0)] = True; fora[Rr + 2:] = True
                    alvo = opaco[y] & fora
                    a[y, alvo, 3] = 0; tirados += int(alvo.sum())
    # fio de sombra que passa dos lados da base: na parte de baixo, cinza puro fora da largura do corpo
    opaco = a[..., 3] > 40
    faixa = [(np.where(r)[0][0], np.where(r)[0][-1]) for r in opaco[int(H * 0.72):int(H * 0.86)] if r.any()]
    if faixa:
        Lm = int(np.median([f[0] for f in faixa])); Rm = int(np.median([f[1] for f in faixa]))
        for y in range(int(H * 0.86), H):
            m = opaco[y]
            if not m.any(): continue
            fora = np.zeros(W, bool); fora[:max(Lm - 2, 0)] = True; fora[Rm + 3:] = True
            alvo = m & fora & (sat[y] <= 6) & (mn[y] >= 150)
            if alvo.sum() >= 3: a[y, alvo, 3] = 0; tirados += int(alvo.sum())
    return tirados


def acabar(nome):
    im = Image.open(os.path.join(IMG, nome + ".webp")).convert("RGBA")
    a = np.asarray(im).copy()
    antes = a[..., 3].copy()
    feito = {"furos": abrir_furos(a, FUROS.get(nome, [])), "vaos": limpar_vaos(a), "franjas": tirar_franjas(a), "sombra": 0 if nome in SEM_BASE else tirar_sombra(a)}
    # véu quase transparente longe do produto (resto de sombra): só fica o serrilhado colado na borda
    veu = (a[..., 3] > 0) & (a[..., 3] <= 40) & ~ndi.binary_dilation(a[..., 3] > 128, iterations=2)
    if veu.sum() >= 4: feito["veu"] = int(veu.sum()); a[veu, 3] = 0
    # ilhas soltas que sobraram (pontos de sombra): só o que for bem pequeno perto do produto
    opaco = a[..., 3] > 40
    rot, n = ndi.label(opaco)
    if n > 1:
        tam = ndi.sum(opaco, rot, range(1, n + 1)); maior = tam.max()
        solto = np.isin(rot, [i + 1 for i, t in enumerate(tam) if t < 0.004 * maior])
        feito["ilhas"] = int(solto.sum()); a[solto, 3] = 0
    mudou = int((np.abs(a[..., 3].astype(int) - antes.astype(int)) > 24).sum())
    out = Image.fromarray(a, "RGBA")
    bb = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    out = out.crop((max(bb[0] - 2, 0), max(bb[1] - 2, 0), min(bb[2] + 2, out.width), min(bb[3] + 2, out.height)))
    return out, feito, mudou


def main():
    aplicar = "--aplicar" in sys.argv
    nomes = [x for x in sys.argv[1:] if not x.startswith("--")] or sorted(f[:-5] for f in os.listdir(IMG) if f.endswith(".webp"))
    os.makedirs(SAIDA, exist_ok=True)
    arq_tam = os.path.join(RAIZ, "data", "fotos.json")
    arq_feito = os.path.join(RAIZ, "data", "acabamento.json")
    tam = json.load(open(arq_tam, encoding="utf8"))
    feitas = json.load(open(arq_feito, encoding="utf8")) if os.path.exists(arq_feito) else {}
    assinatura = lambda n: hashlib.sha1(open(os.path.join(IMG, n + ".webp"), "rb").read()).hexdigest()
    mexidas = 0
    nesta = set()
    for n in nomes:
        if n in COPIAS or feitas.get(n) == assinatura(n): continue
        out, feito, mudou = acabar(n)
        if mudou >= 4:
            mexidas += 1; nesta.add(n)
            print(f"{n:38s} {mudou:6d} px  {feito}  {out.size[0]}x{out.size[1]}")
            out.save(os.path.join(IMG if aplicar else SAIDA, n + ".webp"), "WEBP", quality=88, method=6 if aplicar else 4)
            if aplicar: tam[n] = list(out.size)
        if aplicar: feitas[n] = assinatura(n)
    for destino_n, origem_n in COPIAS.items():
        if destino_n not in nomes: continue
        origem = os.path.join(SAIDA if (not aplicar and origem_n in nesta) else IMG, origem_n + ".webp")
        dados = open(origem, "rb").read()
        if open(os.path.join(IMG, destino_n + ".webp"), "rb").read() == dados: continue          # já é a cópia
        mexidas += 1
        print(f"{destino_n:38s} passa a ser cópia de {origem_n}")
        open(os.path.join(IMG if aplicar else SAIDA, destino_n + ".webp"), "wb").write(dados)
        if aplicar: tam[destino_n] = list(Image.open(origem).size); feitas[destino_n] = assinatura(destino_n)
    if aplicar:
        for n in sorted(f[:-5] for f in os.listdir(IMG) if f.endswith(".webp")): tam[n] = list(Image.open(os.path.join(IMG, n + ".webp")).size)
        open(arq_tam, "w", encoding="utf8").write(json.dumps(tam, ensure_ascii=False))
        json.dump(dict(sorted(feitas.items())), open(arq_feito, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(f"{mexidas} de {len(nomes)} fotos {'regravadas em assets/img' if aplicar else 'com acabamento a fazer (resultado em ' + SAIDA + ')'}.")


if __name__ == "__main__":
    main()
