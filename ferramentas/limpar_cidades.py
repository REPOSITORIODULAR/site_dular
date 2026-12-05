#!/usr/bin/env python3
"""Limpa assets/cidades.json (gerado da planilha de clientes da DULAR).

- tira a linha "Não Informado";
- troca nomes abreviados pelo nome do município (lista ABREVIADOS);
- junta registros que, sem acento e sem "de/da/do", são a mesma cidade no mesmo estado
  (fica o nome mais completo, o maior porte e as coordenadas que houver);
- recalcula o total de cidades. Clientes e estados não mudam.
Uso: python3 ferramentas/limpar_cidades.py
"""
import json
import unicodedata

ARQ = "assets/cidades.json"
ABREVIADOS = {
    "S Sebastião Paraíso": "São Sebastião do Paraíso",
    "S Gonc Rio Abaixo": "São Gonçalo do Rio Abaixo",
    "S Gonçalo Rio Preto": "São Gonçalo do Rio Preto",
    "S Seb Bela Vista": "São Sebastião da Bela Vista",
    "Conceic Mato Dentro": "Conceição do Mato Dentro",
    "Couto de Magalhaes M": "Couto de Magalhães de Minas",
}


def chave(nome, uf):
    s = "".join(ch for ch in unicodedata.normalize("NFD", nome.lower()) if unicodedata.category(ch) != "Mn")
    return uf, tuple(t for t in s.replace("'", " ").split() if t not in {"de", "da", "do", "dos", "das", "d"})


def main():
    dados = json.load(open(ARQ, encoding="utf8"))
    antes = len(dados["c"])
    juntas = {}
    ordem = []
    for linha in dados["c"]:
        nome, uf = ABREVIADOS.get(linha[0], linha[0]), linha[1]
        if chave(nome, uf)[1][:2] == ("nao", "informado"):
            continue
        k = chave(nome, uf)
        if k not in juntas:
            juntas[k] = [nome, uf] + list(linha[2:])
            ordem.append(k)
            continue
        atual = juntas[k]
        if len(nome) > len(atual[0]) or (any(ord(ch) > 127 for ch in nome) and not any(ord(ch) > 127 for ch in atual[0])):
            atual[0] = nome
        if len(linha) > 2:
            atual[2] = max(atual[2], linha[2]) if len(atual) > 2 else linha[2]
        if len(atual) <= 3 and len(linha) > 4:
            atual[3:] = list(linha[3:5])
    dados["c"] = [juntas[k] for k in ordem]
    dados["cidades"] = len(dados["c"])
    json.dump(dados, open(ARQ, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    print(f"cidades: {antes} -> {len(dados['c'])}")


if __name__ == "__main__":
    main()
