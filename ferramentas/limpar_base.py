#!/usr/bin/env python3
"""Tira o "chão" branco que sobrou embaixo de alguns recortes de produto.

Uso: python3 ferramentas/limpar_base.py casco <arquivo.webp> [...]   # produto deitado (ex.: saco de lixo)
     python3 ferramentas/limpar_base.py base  <arquivo.webp> [...]   # frasco em pé com elipse clara na base

casco: guarda o que fica dentro do contorno convexo das partes coloridas ou escuras do produto e
       apaga, fora dele, só os pixels claros e sem cor (o chão do estúdio).
base:  apaga, coluna por coluna, o pedaço da elipse do chão que sobra dos lados da base do frasco.
O arquivo é regravado no lugar, em WebP com a mesma qualidade usada no site.
"""
import sys

import cv2
import numpy as np
from PIL import Image


def abrir(caminho):
    im = Image.open(caminho).convert("RGBA")
    return np.array(im)


def gravar(caminho, rgba):
    Image.fromarray(rgba, "RGBA").save(caminho, "WEBP", quality=86, method=6)


def claro_sem_cor(rgba):
    rgb = rgba[..., :3].astype(np.float32) / 255
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    return (sat < 0.10) & (mx > 0.55)


def casco(rgba):
    alfa = rgba[..., 3] > 40
    rgb = rgba[..., :3].astype(np.float32) / 255
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    produto = alfa & ((sat > 0.20) | (mx < 0.45))
    produto = cv2.morphologyEx(produto.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    pts = cv2.findNonZero(produto)
    if pts is None:
        return rgba, 0
    dentro = np.zeros(alfa.shape, np.uint8)
    cv2.fillConvexPoly(dentro, cv2.convexHull(pts), 1)
    dentro = cv2.dilate(dentro, np.ones((7, 7), np.uint8)).astype(bool)
    # fora do contorno do produto não há nada que preste: o chão claro e a borda suave dele saem inteiros
    apagar = (rgba[..., 3] > 0) & ~dentro
    saida = rgba.copy()
    saida[apagar, 3] = 0
    return saida, int(apagar.sum())


def base(rgba):
    """Coluna por coluna: o trecho opaco mais baixo some quando fica todo nos 10% de baixo da imagem e
    está separado do frasco por um vão transparente (ou não tem nada acima). É a elipse do chão que
    sobra dos lados da base arredondada; embaixo do frasco ela continua colada e não aparece."""
    h, w = rgba.shape[:2]
    alfa = rgba[..., 3] > 40
    limite = int(h * 0.90)
    saida = rgba.copy()
    apagadas = 0
    for x in range(w):
        col = np.flatnonzero(alfa[:, x])
        if not len(col):
            continue
        fim = col[-1]
        k = len(col) - 1
        while k > 0 and col[k - 1] == col[k] - 1:
            k -= 1
        ini = col[k]
        if ini < limite:
            continue
        acima = col[:k]
        if len(acima) and ini - acima[-1] < 3:
            continue
        apagadas += int((saida[ini:fim + 1, x, 3] > 0).sum())
        saida[ini:, x, 3] = 0
    # restos quase transparentes da borda da elipse, nos 10% de baixo
    faixa = saida[limite:, :, 3]
    resto = (faixa > 0) & (faixa <= 40)
    apagadas += int(resto.sum())
    faixa[resto] = 0
    return saida, apagadas


def main():
    modo, arquivos = sys.argv[1], sys.argv[2:]
    for caminho in arquivos:
        rgba = abrir(caminho)
        novo, n = (casco if modo == "casco" else base)(rgba)
        if n:
            gravar(caminho, novo)
        print(f"{caminho}: {n} pixels apagados")


if __name__ == "__main__":
    main()
