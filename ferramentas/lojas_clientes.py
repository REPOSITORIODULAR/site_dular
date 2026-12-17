# Gera assets/lojas.json (mapa "Onde encontrar" e números do site) a partir das planilhas que a logística da DULAR mandou em 16/12/2026:
#   1. "Clientes com compra 2024 a 2026 - enderecos.xlsx": clientes do sistema (Sankhya) com nota de venda no período, com endereço.
#   2. "REL LOJAS ES 16.12.xlsx": as lojas do Supermercados BH no Espírito Santo, abastecidas pelo CD de Viana.
#
# Entram no site:
#   - clientes de MG e ES, pessoa jurídica e ativos no sistema;
#   - que sejam comércio (supermercado, mercearia, atacado, distribuidora, loja de limpeza...), pelo nome ou pela razão social;
#   - as lojas do Supermercados BH no ES (sem o CD).
# Ficam de fora: pessoas físicas, cadastros com nome de pessoa (MEI), representantes, prestadores de serviço, indústrias,
# construção, transporte e afins. Nenhum CPF, CNPJ, telefone ou e-mail vai para o arquivo: só nome, endereço, bairro e CEP.
# O pino fica na cidade (as planilhas não têm coordenadas); cada loja aparece na lista da cidade com o endereço,
# e o link leva ao Google Maps com o endereço completo.
#
# Uso: python3 ferramentas/lojas_clientes.py clientes.xlsx lojas-es.xlsx
import sys, re, json, collections, datetime, importlib.util, openpyxl

spec = importlib.util.spec_from_file_location("lj", "ferramentas/lojas.py"); lj = importlib.util.module_from_spec(spec); spec.loader.exec_module(lj)
sem = lj.sem

FORTE = lj.FORTE[:-3] + r"|HIPER\w*|SUPEMERCADO\w*|SUPERMECADO\w*|MINI ?PRECO|CLEAN|LIMP\w+|BAZAR|DROGARIA|FARMACIA|PAPELARIA E UTILIDADES)\b"
FORA = lj.FORA[:-3] + r"|REPRESENTANTE|CONSTRUCAO|CONSTRUC|LOCACAO|QUEIJARIA|PEDRAS|COOPERATIVA DE TRABALHO|FAZENDA|SITIO|CHACARA|CLUBE|LAVANDERIA|LAVA ?JATO)\b"
EMPRESA = r"\b(LTDA|LIMITADA|EIRELI|EPP|S\.?\s?A\.?|S/A|ME|COMERCIAL|COMERCIO|DISTRIBUIDORA|DISTRIBUICAO|ATACADO|ATACADISTA|CIA)\b"

def e_comercio(razao, fantasia):
    r, f = sem(razao), sem(fantasia)
    if re.search(FORA, r) or re.search(FORA, f): return False
    if re.search(FORTE, r) or re.search(FORTE, f): return True
    # "Distribuidora", "Comercial", "Comércio" contam quando o cadastro é de empresa (não um nome de pessoa).
    return bool(re.search(lj.FRACO, r + " " + f) and re.search(EMPRESA, r))

def bonito(t, nome=False):
    """Maiúsculas de cadastro para o jeito de escrever do site (Supermercado São João, Rua das Flores)."""
    s = sem(t).strip()
    if nome:
        s = re.sub(r"\b(LOJA|LJ|FILIAL|MATRIZ|UNIDADE)\b\.?\s*\d*.*$", " ", s)            # "LOJA 12", "LJ 18" e o que vem depois
        s = re.sub(r"\b(LTDA|LIMITADA|EIRELI|EPP|S\.?A\.?|S/A|ME)\b\.?", " ", s)
    s = re.sub(r"\(.*?(\)|$)", " ", s)                       # observações entre parênteses
    s = re.sub(r"\d[\d./-]{5,}", " ", s)                      # sequências longas de números (documentos)
    toks = [x for x in re.sub(r"\s+", " ", s).strip(" -.,/").split(" ") if x]
    while toks and toks[-1].strip(".,") in lj.FIM: toks.pop()
    partes = []
    for i, x in enumerate(toks):
        limpo = re.sub(r"[^A-Z0-9&]", "", x)
        if i and limpo in lj.MINUSCULAS: partes.append(x.lower())
        elif limpo in lj.ACENTOS or limpo in lj.CURTAS: partes.append(lj.com_acento(x))
        elif "&" in x or re.fullmatch(r"[A-Z](\.[A-Z])+\.?", x) or (len(limpo) <= 3 and not limpo.isdigit()) or re.search(r"\d", x): partes.append(x)
        else: partes.append(lj.com_acento(x))
    return " ".join(partes).strip(" ,-")

ABREV = {"AV": "Av.", "AVE": "Av.", "R": "Rua", "RUA": "Rua", "ROD": "Rod.", "PCA": "Praça", "PC": "Praça", "AL": "Al.", "TV": "Tv.", "TRAV": "Tv.",
         "EST": "Estr.", "ESTR": "Estr.", "BR": "BR", "MG": "MG", "LJ": "Loja", "PAV": "Pav.", "QD": "Qd.", "LT": "Lt.", "KM": "km", "SN": "s/n"}
def via(t):
    t = "" if "<" in str(t or "") else str(t or "")
    toks = sem(t).replace(".", ". ").split()
    if len(toks) > 1 and toks[0].strip(".") == "R" and toks[1].strip(".") in ("AV", "AVENIDA", "ROD", "RODOVIA", "PCA", "PRACA"): toks = toks[1:]
    if len(toks) > 1 and toks[0].strip(".") in ("AV", "R", "ROD", "PCA", "AL", "TV", "EST") and toks[1].startswith(("AVENIDA", "RUA", "RODOVIA", "PRACA", "ALAMEDA", "TRAVESSA", "ESTRADA")): toks = toks[1:]
    saida = []
    for i, x in enumerate(toks):
        k = x.strip(".,")
        if k in ABREV: w = ABREV[k] + ("," if x.endswith(",") else "")
        elif i and k in lj.MINUSCULAS: w = x.lower()
        elif re.fullmatch(r"[IVXLC]+", k) and len(k) > 1: w = x
        else: w = bonito(x) or x
        if saida and w.strip(".,").lower() == saida[-1].strip(".,").lower(): continue
        saida.append(w)
    return re.sub(r"\s+", " ", " ".join(saida)).strip(" ,")
def endereco(rua, num):
    rua, num = via(rua), str(num or "").strip()
    num = "" if sem(num) in ("", "SN", "S/N", "0") or "<" in num else bonito(num)
    if num and re.search(r"\b" + re.escape(num) + r"$", rua): num = ""
    return f"{rua}, {num}" if num else (f"{rua}, s/n" if rua else "")

def nome_exibido(razao, fantasia):
    r, f = str(razao or ""), str(fantasia or "")
    if sem(r).startswith("SUPERMERCADOS BH"): return "Supermercados BH"
    if sem(r).startswith("DMA DISTRIBUIDORA"): return "DMA Distribuidora"
    for cand in (f, r):
        if not cand or re.fullmatch(r"\s*(LOJA|FILIAL|MATRIZ)\b.*", sem(cand)): continue
        partes = [x for x in re.split(r"\s+[-/]\s+", cand) if len(x.strip()) >= 4]
        cand = partes[0] if partes else cand
        n = bonito(cand, nome=True)
        if len(n) >= 3: return n[:60]
    return ""

def main():
    clientes, lojas_es = sys.argv[1], sys.argv[2]
    sedes = json.load(open("assets/mapa/sedes.json", encoding="utf8"))
    mun = {(lj.chave_cidade(c[0]), c[1]): (c[0], c[3], c[2], c[4]) for c in sedes}
    def cidade(nome, uf):
        ch = lj.chave_cidade(str(nome or "")); ch = lj.APELIDOS.get(ch, ch)
        return mun.get((ch, uf))
    cidades, vistos = {}, set()
    cont = collections.Counter(); sem_cidade = collections.Counter()
    def entra(nome, achou, uf, rua, bairro, cep):
        chave = (sem(nome), sem(rua), achou[3])
        if chave in vistos: cont["repetido"] += 1; return
        vistos.add(chave)
        c = cidades.setdefault((achou[0], uf), {"pos": (achou[1], achou[2]), "ibge": achou[3], "lojas": []})
        c["lojas"].append([nome, 0, [rua, bairro, lj.cep(cep), "", None, None]])
    ws = openpyxl.load_workbook(clientes, read_only=True, data_only=True).active
    for n, r in enumerate(ws.iter_rows(values_only=True)):
        if n == 0: continue
        r = [lj.celula(x) for x in (list(r) + [None] * 19)[:19]]
        uf = r[10].upper()
        if uf not in ("MG", "ES"): cont["fora de MG e ES"] += 1; continue
        if r[4] != "Jurídica": cont["pessoa física"] += 1; continue
        if r[18] != "Sim": cont["inativo no sistema"] += 1; continue
        if not (sem(r[1]).startswith("SUPERMERCADOS BH") or e_comercio(r[1], r[2])): cont["não é comércio / nome de pessoa"] += 1; continue
        if "CD " in sem(r[2]) + " " or sem(r[2]).endswith(" CD"): cont["centro de distribuição"] += 1; continue
        achou = cidade(r[9], uf)
        if not achou: sem_cidade[f"{r[9]} - {uf}"] += 1; continue
        nome = nome_exibido(r[1], r[2])
        if not nome: cont["sem nome"] += 1; continue
        entra(nome, achou, uf, endereco(r[5], r[6]), "" if "<" in r[8] else bonito(r[8]), r[11]); cont["entrou (clientes)"] += 1
    ws = openpyxl.load_workbook(lojas_es, read_only=True, data_only=True).active
    for n, r in enumerate(ws.iter_rows(values_only=True)):
        if n == 0: continue
        r = [lj.celula(x) for x in (list(r) + [None] * 13)[:13]]
        if not r[0] or re.search(r"\bCD\b", sem(r[1])): cont["ES: CD ou vazio"] += 1; continue
        achou = cidade(r[9], r[10].upper() or "ES")
        if not achou: sem_cidade[f"{r[9]} - ES"] += 1; continue
        antes = len(vistos)
        entra("Supermercados BH", achou, "ES", endereco(r[5], r[6]), bonito(r[7]), r[11])
        cont["entrou (lojas BH no ES)" if len(vistos) > antes else "ES: já estava"] += 1
    lista = []
    for (nome, uf), c in cidades.items():
        lojas = sorted(c["lojas"], key=lambda x: (sem(x[0]), sem(x[2][0])))
        lista.append([nome, uf, round(c["pos"][0], 4), round(c["pos"][1], 4), len(lojas), lojas, c["ibge"]])
    lista.sort(key=lambda x: (-x[4], sem(x[0])))
    total = sum(x[4] for x in lista)
    saida = {"atualizado": datetime.date.today().strftime("%Y-%m"), "fonte": "clientes com compra de 2024 a 2026 (DULAR, 16/12/2026)", "lojas": total, "cidades": len(lista),
             "uf": sorted({x[1] for x in lista}, key=lambda u: -sum(x[4] for x in lista if x[1] == u)), "c": lista}
    json.dump(saida, open("assets/lojas.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    print(f"assets/lojas.json: {total} pontos de venda em {len(lista)} cidades ({', '.join(saida['uf'])}).")
    print("Contagem:", dict(cont))
    print("Cidade não reconhecida:", dict(sem_cidade))

if __name__ == "__main__":
    main()
