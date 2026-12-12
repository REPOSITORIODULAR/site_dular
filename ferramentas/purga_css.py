#!/usr/bin/env python3
"""Remove de assets/site.css as regras que nenhuma página usa mais.

Uso: python3 ferramentas/purga_css.py [--aplicar]
Sem --aplicar, só mostra o que sairia. Rode depois de `node build.mjs` e `node previa.mjs`.

Uma classe conta como usada quando aparece no HTML gerado (dist/ e previa/), em qualquer
texto dos scripts do site (assets/*.js) ou dos geradores (build.mjs, previa.mjs), ou quando
começa com um prefixo montado em tempo de geração (ex.: `t-${cor}`). Regras sem classe
(elementos, atributos) ficam sempre. @keyframes sem uso também saem.
"""
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = os.path.join(RAIZ, "assets", "site.css")


def ler(caminho):
    with open(caminho, encoding="utf8") as f:
        return f.read()


# Classes criadas por bibliotecas de terceiros (assets/vendor), que não aparecem no HTML nem nos scripts do site.
PREFIXOS_DE_FORA = {"maplibregl-"}


def classes_usadas():
    usadas, prefixos = set(), set(PREFIXOS_DE_FORA)
    for pasta in ("dist", "previa"):
        for raiz, _, arquivos in os.walk(os.path.join(RAIZ, pasta)):
            for nome in arquivos:
                if nome.endswith(".html"):
                    html = ler(os.path.join(raiz, nome))
                    for attr in re.findall(r'class="([^"]*)"', html):
                        usadas.update(attr.split())
    fontes = [os.path.join(RAIZ, "build.mjs"), os.path.join(RAIZ, "previa.mjs")]
    fontes += [os.path.join(RAIZ, "assets", n) for n in os.listdir(os.path.join(RAIZ, "assets")) if n.endswith(".js")]
    for caminho in fontes:
        texto = ler(caminho)
        usadas.update(re.findall(r"[A-Za-z_][\w-]*", texto))
        prefixos.update(re.findall(r"([A-Za-z][\w-]*-)\$\{", texto))
        prefixos.update(re.findall(r"[\"']([A-Za-z][\w-]*-)[\"']\s*\+", texto))
    return usadas, prefixos


def blocos(css):
    """Separa o CSS em itens de primeiro nível: (prelúdio, corpo ou None)."""
    itens, i, n = [], 0, len(css)
    while i < n:
        if css.startswith("/*", i):
            j = css.find("*/", i)
            j = n if j < 0 else j + 2
            itens.append((css[i:j], None))
            i = j
            continue
        if css[i].isspace():
            i += 1
            continue
        j = i
        while j < n and css[j] not in "{;":
            j += 1
        if j >= n or css[j] == ";":
            itens.append((css[i:j + 1], None))
            i = j + 1
            continue
        prof, k = 1, j + 1
        while k < n and prof:
            if css[k] == "{":
                prof += 1
            elif css[k] == "}":
                prof -= 1
            k += 1
        itens.append((css[i:j].strip(), css[j + 1:k - 1]))
        i = k
    return itens


def partir_seletores(lista):
    partes, atual, prof = [], "", 0
    for c in lista:
        if c in "([":
            prof += 1
        elif c in ")]":
            prof -= 1
        if c == "," and prof == 0:
            partes.append(atual.strip())
            atual = ""
        else:
            atual += c
    if atual.strip():
        partes.append(atual.strip())
    return partes


def sem_negacoes(seletor):
    """Tira o conteúdo de :not(...), que não precisa existir para a regra valer."""
    saida, i = "", 0
    while i < len(seletor):
        if seletor.startswith(":not(", i):
            prof, j = 1, i + 5
            while j < len(seletor) and prof:
                prof += seletor[j] == "("
                prof -= seletor[j] == ")"
                j += 1
            i = j
        else:
            saida += seletor[i]
            i += 1
    return saida


def limpar(css, usadas, prefixos, removidos):
    def viva(classe):
        return classe in usadas or any(classe.startswith(p) for p in prefixos)

    saida = []
    for prel, corpo in blocos(css):
        if corpo is None:
            saida.append(prel)
            continue
        if prel.startswith("@"):
            nome = prel.split()[0].split("(")[0]
            if nome in ("@media", "@supports", "@layer", "@container"):
                dentro = limpar(corpo, usadas, prefixos, removidos)
                if dentro.strip():
                    saida.append(prel + "{" + dentro + "}")
            else:
                saida.append(prel + "{" + corpo + "}")
            continue
        if not corpo.strip():
            removidos.append(prel + " (vazia)")
            continue
        vivos = []
        for seletor in partir_seletores(prel):
            exigidas = re.findall(r"\.(-?[A-Za-z_][\w-]*)", re.sub(r"\[[^\]]*\]", "", sem_negacoes(seletor)))
            if all(viva(c) for c in exigidas):
                vivos.append(seletor)
            else:
                removidos.append(seletor)
        if vivos:
            saida.append(",".join(vivos) + "{" + corpo + "}")
    return "\n".join(saida)


def tirar_keyframes(css, removidos):
    nomes = set(re.findall(r"@keyframes\s+([\w-]+)", css))
    corpo_sem = re.sub(r"@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}", "", css)
    mortos = {n for n in nomes if not re.search(r"animation(?:-name)?\s*:[^;}]*\b" + re.escape(n) + r"\b", corpo_sem)}
    for n in sorted(mortos):
        css = re.sub(r"@keyframes\s+" + re.escape(n) + r"\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}\n?", "", css)
        removidos.append("@keyframes " + n)
    return css


def main():
    css = ler(CSS)
    usadas, prefixos = classes_usadas()
    removidos = []
    novo = limpar(css, usadas, prefixos, removidos)
    novo = tirar_keyframes(novo, removidos)
    novo = re.sub(r"\n{3,}", "\n\n", novo).strip() + "\n"
    print(f"antes: {len(css.encode()) / 1024:.1f} KB; depois: {len(novo.encode()) / 1024:.1f} KB; seletores removidos: {len(removidos)}")
    print("prefixos preservados:", ", ".join(sorted(prefixos)))
    if "--lista" in sys.argv:
        print("\n".join(removidos))
    if "--aplicar" in sys.argv:
        with open(CSS, "w", encoding="utf8") as f:
            f.write(novo)
        print("assets/site.css atualizado")


if __name__ == "__main__":
    main()
