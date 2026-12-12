# Gera assets/lojas.json: os pontos de venda que aparecem no mapa de "Onde encontrar".
#
# Fonte: a planilha Parceiros.xls do Drive da DULAR (razão social + cidade/UF), entregue para o mapa de localização.
# A planilha mistura clientes, fornecedores, fretes, funcionários e pessoas físicas. Por isso só entram no site:
#   - cadastros de Minas Gerais e do Espírito Santo (a área de atendimento da DULAR);
#   - nomes de comércio que revende para o consumidor (supermercado, mercearia, atacado, embalagens, limpeza...).
# Ficam de fora: pessoas físicas, nomes com CPF, indústrias, transportadoras, prestadores de serviço e qualquer
# cadastro que não seja claramente uma loja. Nenhum CPF ou CNPJ vai para o arquivo.
#
# A posição de cada cidade vem da tabela pública de municípios (IBGE), em kelvins/municipios-brasileiros.
# Uso: python3 ferramentas/lojas.py caminho/Parceiros.xls caminho/municipios.csv [--planilha saida.xlsx]
#
# Endereços: a planilha da DULAR não traz endereço, por isso o mapa mostra um pino por cidade. Para ter um pino por
# loja, com o endereço no balão, a DULAR completa a planilha gerada por --planilha (ou exporta do sistema as mesmas
# colunas) e o arquivo é refeito com:
#   python3 ferramentas/lojas.py caminho/Parceiros.xls caminho/municipios.csv --enderecos planilha-completa.xlsx
# Nesse modo a lista vem da planilha completa: linha com "N" em "Mostrar no site?" sai, o nome fantasia (se houver)
# substitui o nome, e a loja com endereço entra sozinha, como [nome, 0, [endereço, bairro, CEP, telefone, longitude, latitude]].
# Longitude e latitude são opcionais (colunas K e L): sem elas o endereço aparece na lista, mas a loja não ganha pino.
import sys, re, json, csv, unicodedata, collections, datetime, xlrd

def sem(s):
    return unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().upper()

FORTE = r"\b(SUPERMERCADOS?|SUPERMERC\w*|HIPERMERCADOS?|MERCADOS?|MERCADINHOS?|MINI ?MERCADOS?|MINI ?BOX|MERCEARIAS?|ATACAD\w+|ATACAREJO|VAREJAO|VAREJISTA|SACOLAO|HORTIFRUTI\w*|EMPORIO|ARMAZEM|MERCANTIL|EMBALAGENS|DESCARTAVEIS|UTILIDADES|CEREALISTA|SECOS E MOLHADOS|DMA DISTRIBUIDORA|CASA DE LIMPEZA|PRODUTOS DE LIMPEZA|MATERIAIS? DE LIMPEZA)\b"
FRACO = r"\b(COMERCIAL|DISTRIBUIDORA|DISTRIBUICAO|COMERCIO|LOJAS?)\b"
RAMO = r"\b(ALIMENTOS|ALIMENTICIOS|GENEROS|LIMPEZA|HIGIENE|BEBIDAS|CEREAIS|FRIOS|DOCES|CONVENIENCIA)\b"
FORA = r"\b(INDUSTRIA\w*|INDUSTRIAL|INDUSTRIAIS|IND|PNEUS|CONSTRUC\w+|FERRAGENS|AUTO\w*|PECAS|TINTAS|RACOES|TRANSPORT\w+|LOGISTICA|REPRESENTAC\w+|SERVICOS|LABORATORIO\w*|EQUIPAMENTOS|MAQUINAS|QUIMICA|QUIMICOS|PLASTIC\w+|PAPEL|PAPEIS|ROTULOS|GRAFICA|IMPORTA\w+|EXPORTA\w+|RESTAURANTE|LANCHONETE|PIZZA\w*|HOTEL|POUSADA|MOTEL|HOSPITAL|CLINICA|ESCOLA|COLEGIO|IGREJA|CONDOMINIO|PREFEITURA|ASSOCIACAO|POSTO|COMBUSTIVEIS|GAS|FRETE|FUNCIONARIO|CONFECC\w+|UNIFORMES|MOVEIS|ELETRO\w*|INFORMATICA|PAPELARIA|TELECOM\w*|ENGENHARIA|CONTABIL\w*|ADVOGADOS|SEGUROS|BANCO|TECIDOS|BRINDES|PRESENTES|E-?COMMERCE|SOLUCOES|NAO INFORMADO|NULO)\b"

def e_loja(nome):
    s = sem(nome)
    if re.search(r"(?<!\d)\d{11}(?!\d)", re.sub(r"[.\-/]", "", s)): return False      # CPF no nome: pessoa física
    if re.search(FORA, s): return False
    if re.search(FORTE, s): return True
    return bool(re.search(FRACO, s) and re.search(RAMO, s))

# ---------- Nome que aparece no site ----------
ACENTOS = {"COMERCIO": "Comércio", "SAO": "São", "JOAO": "João", "JOSE": "José", "IRMAOS": "Irmãos", "IRMAO": "Irmão", "VAREJAO": "Varejão",
           "SACOLAO": "Sacolão", "ATACADAO": "Atacadão", "EMPORIO": "Empório", "ARMAZEM": "Armazém", "ACOUGUE": "Açougue",
           "DESCARTAVEIS": "Descartáveis", "ALIMENTICIOS": "Alimentícios", "GENEROS": "Gêneros", "DISTRIBUICAO": "Distribuição",
           "CONSERVACAO": "Conservação", "ORGANIZACAO": "Organização", "UNIAO": "União", "PAO": "Pão", "ESQUINAO": "Esquinão",
           "TRIANGULO": "Triângulo", "LIDER": "Líder", "FENIX": "Fênix", "CANAA": "Canaã", "VITORIA": "Vitória", "JANUARIA": "Januária",
           "GOIANIA": "Goiânia", "AMELIA": "Amélia", "DAMIAO": "Damião", "ESCRITORIO": "Escritório", "DOMESTICAS": "Domésticas",
           "PRACA": "Praça", "AVIAO": "Avião", "SUPERACAO": "Superação", "SIMOES": "Simões", "GONCALVES": "Gonçalves", "ARAUJO": "Araújo",
           "CONCEICAO": "Conceição", "ANTONIO": "Antônio", "SEBASTIAO": "Sebastião", "FATIMA": "Fátima", "GRACA": "Graça",
           "ESPERANCA": "Esperança", "ECONOMICO": "Econômico", "ECONOMICA": "Econômica", "AGUA": "Água", "PRECO": "Preço", "FAMILIA": "Família",
           "MINEIRAO": "Mineirão", "PARAISO": "Paraíso", "CAFE": "Café", "LUCIA": "Lúcia", "MARCIA": "Márcia", "CESAR": "César", "JUNIOR": "Júnior",
           "LOURENCO": "Lourenço", "MAGALHAES": "Magalhães", "GUIMARAES": "Guimarães", "BRASILIA": "Brasília", "AMERICA": "América",
           "GLORIA": "Glória", "CORACAO": "Coração", "SERTAO": "Sertão", "PATRAO": "Patrão", "CAMPEAO": "Campeão", "PRINCIPE": "Príncipe",
           "TRES": "Três", "CEU": "Céu", "MAE": "Mãe", "IRMA": "Irmã", "SANTISSIMA": "Santíssima", "ESPIRITO": "Espírito", "JOAQUIM": "Joaquim",
           "INACIO": "Inácio", "ESTEVAO": "Estêvão", "ROMAO": "Romão", "SALOMAO": "Salomão", "FELICIO": "Felício", "VINICIUS": "Vinícius",
           "MARILIA": "Marília", "CECILIA": "Cecília", "EMILIA": "Emília", "MONICA": "Mônica", "VERONICA": "Verônica", "ANGELA": "Ângela",
           "ANGELO": "Ângelo", "ANDRE": "André", "TOME": "Tomé", "BARAO": "Barão", "CAPITAO": "Capitão", "SERGIO": "Sérgio", "ROGERIO": "Rogério",
           "MARIO": "Mário", "FLAVIO": "Flávio", "FABIO": "Fábio", "CLAUDIO": "Cláudio", "JULIO": "Júlio", "OTAVIO": "Otávio", "TULIO": "Túlio",
           "VARZEA": "Várzea", "CORREGO": "Córrego", "RIBEIRAO": "Ribeirão", "GRAO": "Grão", "FEIJAO": "Feijão", "MACA": "Maçã", "ACAI": "Açaí",
           "PROMOCAO": "Promoção", "SOLUCAO": "Solução", "OPCAO": "Opção", "NACAO": "Nação", "ESTACAO": "Estação", "POPULACAO": "População",
           "JARDIM": "Jardim", "SITIO": "Sítio", "ULTIMA": "Última", "UNICO": "Único", "UNICA": "Única", "BASICO": "Básico", "BASICA": "Básica",
           "OTIMO": "Ótimo", "OTIMA": "Ótima", "PRATICO": "Prático", "ECONOMIA": "Economia", "REGIAO": "Região", "PADRAO": "Padrão",
           "VAREJOES": "Varejões", "ALIANCA": "Aliança", "CABECA": "Cabeça", "BALANCA": "Balança", "POUPANCA": "Poupança", "CRIANCA": "Criança",
           "CONFIANCA": "Confiança", "AMERICO": "Américo", "HELIO": "Hélio", "CELIO": "Célio", "LELIO": "Lélio", "DELIO": "Délio", "UTENSILIOS": "Utensílios", "DOMISSANITARIOS": "Domissanitários", "PARANAIBA": "Paranaíba",
           "PINTOPOLIS": "Pintópolis", "CEMA": "CEMA", "BARRACAO": "Barracão", "MATERIAIS": "Materiais", "DESCARTAVEL": "Descartável", "HIGIENICOS": "Higiênicos",
           "ALIMENTICIO": "Alimentício", "ALIMENTACAO": "Alimentação", "SUPERMERCADISTAS": "Supermercadistas", "ECONOMIZE": "Economize", "POPULAR": "Popular", "IPE": "Ipê", "HIPOLITO": "Hipólito", "MULTIPLO": "Múltiplo", "AUTENTICA": "Autêntica", "ARMAZENS": "Armazéns",
           "ACOUGUE,": "Açougue,", "PEIXARIA": "Peixaria", "ESKINAO": "Eskinão", "CANDEIAO": "Candeião"}
MINUSCULAS = {"DE", "DA", "DO", "DAS", "DOS", "E", "EM", "DI", "DEL", "DU", "PARA", "COM", "A", "O", "AS", "OS", "NA", "NO"}
# Palavras curtas que são palavras de verdade; as outras com até três letras ficam em maiúsculas (são siglas).
CURTAS = {"BAR", "BOM", "BOA", "SOL", "MAR", "LAR", "REI", "PAI", "MAE", "TIA", "TIO", "ZE", "DOM", "SUL", "RIO", "LUZ", "PAZ", "FE", "CEU", "UAI",
          "TOP", "MIX", "VIP", "BIG", "KI", "NEW", "PET", "SAO", "VO", "DEZ", "BEM", "TEM", "SIM", "MAX", "PAO", "CIA", "VIA", "ANA", "EVA", "LEO",
          "LUA", "MEL", "SAL", "POR", "DIA", "COR", "FIM", "TOM", "SOM", "REI", "LEI", "VAI", "AVE", "ASA", "EMA", "ILHA", "NOVA", "NOVO", "CHA", "UVA", "ELO", "ELA", "ELE", "SEU", "SUA", "MEU", "MAIS", "TEM", "VEM", "QUE", "UM", "UMA", "DOIS", "SO", "JA"}
FIM = {"LTDA", "LIMITADA", "LTD", "LT", "EIRELI", "EIRELLI", "EIREL", "EIRE", "EPP", "ME", "M.E", "MEI", "S/A", "S.A", "S.A.", "SA", "CD", "VE", "OK", "EL"}
SITUACAO = r"PROTEST|CH SEM|CHEQUE|INADIMPL|BLOQUE|SERASA|COBRANCA"      # anotações internas de crédito: o cadastro não vai para o site
VOCAB = set()      # palavras inteiras vistas na planilha, para reconhecer a última palavra cortada pelo limite de 60 letras

def com_acento(t):
    limpo = re.sub(r"[^A-Z0-9&]", "", t)
    if limpo in ACENTOS: return t.replace(limpo, ACENTOS[limpo])
    baixo = t[:1] + t[1:].lower()
    baixo = re.sub(r"(?<=[a-z])([-'])([a-z])", lambda m: m.group(1) + m.group(2).upper(), baixo)
    if len(limpo) >= 5 and re.search(r"[AIUNPR]CAO$", limpo) and limpo not in ("BARRACAO",): return baixo[:-3] + "ção"
    if len(limpo) >= 4 and limpo.endswith("AO"): return baixo[:-2] + "ão"
    if len(limpo) >= 5 and limpo.endswith("OES"): return baixo[:-3] + "ões"
    return baixo

def nome_site(bruto):
    s = sem(bruto)
    if re.search(SITUACAO, s): return ""
    if s.startswith("SUPERMERCADOS BH "): return "Supermercados BH"
    if s.startswith("DMA DISTRIBUIDORA"): return "DMA Distribuidora"
    cortado = len(bruto) >= 49      # a planilha corta a razão social em 50, 60 ou 80 letras
    s = re.sub(r"\(.*$", " ", s)                          # observações entre parênteses (loja, bairro, anotação), fechadas ou não
    s = re.sub(r"\d[\d./-]{5,}", " ", s)                  # qualquer sequência longa de números (documentos)
    # Depois de " - " costuma vir bairro, rua ou anotação interna: fica o trecho até a palavra que diz que é uma loja.
    trechos = [t.strip() for t in re.split(r"\s+-\s*|\s*-\s+", s) if t.strip()]
    for k, t in enumerate(trechos):
        if re.search(FORTE, t) or (re.search(FRACO, t) and re.search(RAMO, t)): s = " ".join(trechos[:k + 1]); break
    else: return ""
    s = re.sub(r"\b(LOJA|LJ|FILIAL|MATRIZ)\b\s*\d*.*$", " ", s)   # "LOJA 12", "FILIAL 3" e o que vem depois
    s = re.sub(r"\bSUPERMERC\b\.?", "SUPERMERCADO", s.replace(",", ", "))
    s = re.sub(r"\bDISTRIB\b\.?", "DISTRIBUIDORA ", s)
    tokens = [t for t in re.sub(r"\s+", " ", s).strip(" -.,/").split(" ") if not re.fullmatch(r"(LTDA|LIMITADA|EIRELI|EPP)([-./]+(ME|EPP|LTDA))*[-.]?", t)]
    ultima = re.sub(r"[^A-Z]", "", tokens[-1]) if tokens else ""
    if cortado and tokens and (len(ultima) < 2 or ultima not in VOCAB): tokens.pop()
    while tokens and (tokens[-1].strip(".,") in FIM or tokens[-1] in ("E", "DE", "DA", "DO", "&", "-", ",")): tokens.pop()
    if not tokens or len(" ".join(tokens)) < 3: return ""
    partes = []
    for i, t in enumerate(tokens):
        limpo = re.sub(r"[^A-Z0-9&]", "", t)
        if i and limpo in MINUSCULAS: partes.append(t.lower())
        elif limpo in ACENTOS or limpo in CURTAS: partes.append(com_acento(t))
        elif "&" in t or re.fullmatch(r"[A-Z](\.[A-Z])+\.?", t) or len(limpo) <= 3 or re.search(r"\d", t): partes.append(t)
        else: partes.append(com_acento(t))
    return " ".join(partes).rstrip(",")

# ---------- Campos da planilha completa ----------
def texto(v, limite):
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f<>]", " ", str(v or ""))).strip()[:limite]
def celula(x):
    # O Excel guarda CEP e telefone digitados só com números como número: 32010000.0 volta a ser "32010000".
    if x is None: return ""
    if isinstance(x, float) and x.is_integer(): x = int(x)
    return str(x).strip()
def cep(v):
    d = re.sub(r"\D", "", str(v or ""))
    d = d.zfill(8) if len(d) == 7 else d
    return f"{d[:5]}-{d[5:]}" if len(d) == 8 else ""
def telefone(v):
    d = re.sub(r"\D", "", str(v or ""))
    if len(d) == 11: return f"({d[:2]}) {d[2:7]}-{d[7:]}"
    if len(d) == 10: return f"({d[:2]}) {d[2:6]}-{d[6:]}"
    return ""
def numero(v):
    try: return float(str(v).replace(",", "."))
    except ValueError: return None

# ---------- Cidades ----------
def chave_cidade(nome):
    t = re.sub(r"[^A-Z ]", " ", sem(nome).replace("S.", "SAO ").replace("STA ", "SANTA ").replace("STO ", "SANTO "))
    return " ".join(p for p in t.split() if p not in ("DE", "DO", "DA", "DOS", "DAS", "D"))
APELIDOS = {"CONCEIC MATO DENTRO": "CONCEICAO MATO DENTRO"}

def main():
    opcoes = {i + 1 for i, a in enumerate(sys.argv) if a in ("--planilha", "--enderecos")}
    args = [a for i, a in enumerate(sys.argv) if i > 0 and not a.startswith("--") and i not in opcoes]
    if len(args) < 2: sys.exit(__doc__ or "uso: lojas.py Parceiros.xls municipios.csv [--planilha saida.xlsx]")
    planilha = sys.argv[sys.argv.index("--planilha") + 1] if "--planilha" in sys.argv else ""
    enderecos = sys.argv[sys.argv.index("--enderecos") + 1] if "--enderecos" in sys.argv else ""
    uf_cod = {"MG": "31", "ES": "32"}
    mun = {}
    for r in csv.DictReader(open(args[1], encoding="utf-8-sig")):
        if r["codigo_uf"] in ("31", "32"): mun[(chave_cidade(r["nome"]), r["codigo_uf"])] = (r["nome"], float(r["latitude"]), float(r["longitude"]), int(r["codigo_ibge"]))
    sh = xlrd.open_workbook(args[0]).sheet_by_index(0)
    for r in range(sh.nrows):
        linha = sem(str(sh.cell_value(r, 0)))
        if len(linha) < 46: VOCAB.update(re.sub(r"[^A-Z]", "", t) for t in linha.split())
    cidades, fora_area, sem_cidade, bruto = {}, 0, collections.Counter(), []
    def cidade_de(nome_cidade, uf):
        ch = chave_cidade(nome_cidade); ch = APELIDOS.get(ch, ch)
        return mun.get((ch, uf_cod[uf])) if uf in uf_cod else None
    def entra(exibido, achou, uf, extra=None):
        c = cidades.setdefault((achou[0], uf), {"pos": achou[1:3], "ibge": achou[3], "lojas": collections.Counter(), "com": []})
        if extra: c["com"].append([exibido, 0, extra])
        else: c["lojas"][exibido] += 1
    com_endereco = com_pino = ocultas = 0
    if enderecos:
        import openpyxl
        ws = openpyxl.load_workbook(enderecos, read_only=True, data_only=True).active
        for n, linha in enumerate(ws.iter_rows(values_only=True)):
            v = [celula(x) for x in (list(linha) + [None] * 12)[:12]]
            if n == 0 or not v[0]: continue
            if v[9].upper().startswith("N"): ocultas += 1; continue
            uf = v[3].upper(); achou = cidade_de(v[2], uf)
            if not achou: sem_cidade[f"{v[2]} - {uf}"] += 1; continue
            exibido = texto(v[4], 60) or texto(v[1], 60) or nome_site(v[0])
            if not exibido: continue
            extra = None
            if v[5]:
                lat, lon = numero(v[10]), numero(v[11])
                dentro = lat is not None and lon is not None and -23.6 <= lat <= -13.6 and -52.0 <= lon <= -38.8
                extra = [texto(v[5], 90), texto(v[6], 40), cep(v[7]), telefone(v[8]), round(lon, 5) if dentro else None, round(lat, 5) if dentro else None]
                com_endereco += 1; com_pino += dentro
            entra(exibido, achou, uf, extra)
            bruto.append((v[0], exibido, achou[0], uf))
    else:
        for r in range(sh.nrows):
            nome, local = str(sh.cell_value(r, 0)).strip(), str(sh.cell_value(r, 1)).strip()
            if not nome or nome.lower().startswith("razão"): continue
            if not e_loja(nome): continue
            m = re.match(r"^(.*?)\s*-\s*([A-Za-z]{2})\s*$", local)
            if not m or m.group(2).upper() not in uf_cod: fora_area += 1; continue
            uf = m.group(2).upper()
            achou = cidade_de(m.group(1), uf)
            if not achou: sem_cidade[local] += 1; continue
            exibido = nome_site(nome)
            if not exibido: continue
            entra(exibido, achou, uf)
            bruto.append((nome, exibido, achou[0], uf))
    lista = []
    for (nome, uf), c in cidades.items():
        lojas = sorted(c["lojas"].items(), key=lambda x: (-x[1], sem(x[0])))
        com = sorted(c["com"], key=lambda x: (sem(x[0]), sem(x[2][0])))
        lista.append([nome, uf, round(c["pos"][0], 4), round(c["pos"][1], 4), sum(c["lojas"].values()) + len(com), com + [[n, q] if q > 1 else [n] for n, q in lojas], c["ibge"]])
    lista.sort(key=lambda x: (-x[4], sem(x[0])))
    total = sum(x[4] for x in lista)
    saida = {"atualizado": datetime.date.today().strftime("%Y-%m"), "lojas": total, "cidades": len(lista), "uf": sorted({x[1] for x in lista}, key=lambda u: -sum(x[4] for x in lista if x[1] == u)), "c": lista}
    json.dump(saida, open("assets/lojas.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    print(f"assets/lojas.json: {total} pontos de venda em {len(lista)} cidades ({', '.join(saida['uf'])}).")
    print(f"Fora de MG e ES (não entram): {fora_area}. Cidade não reconhecida: {sum(sem_cidade.values())} {dict(sem_cidade)}")
    if enderecos: print(f"Planilha completa: {com_endereco} lojas com endereço, {com_pino} com posição no mapa, {ocultas} marcadas para não aparecer.")
    if planilha:
        import openpyxl
        from openpyxl.styles import Font, PatternFill, Alignment
        wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Pontos de venda"
        ws.append(["Razão social (planilha da DULAR)", "Nome que aparece no site", "Cidade", "UF", "Nome fantasia (se for diferente)", "Endereço (rua e número)", "Bairro", "CEP", "Telefone da loja (opcional)", "Mostrar no site? (S/N)", "Latitude (opcional)", "Longitude (opcional)"])
        for linha in sorted(bruto, key=lambda x: (x[3], sem(x[2]), sem(x[1]))): ws.append(list(linha) + ["", "", "", "", "", "S", "", ""])
        for c in ws[1]: c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="0A3FA8"); c.alignment = Alignment(wrap_text=True, vertical="center")
        for col, larg in zip("ABCDEFGHIJKL", (52, 38, 26, 6, 30, 40, 22, 12, 20, 14, 12, 12)): ws.column_dimensions[col].width = larg
        ws.freeze_panes = "A2"; ws.auto_filter.ref = ws.dimensions; ws.row_dimensions[1].height = 34
        wb.save(planilha); print("Planilha para a DULAR completar:", planilha, f"({len(bruto)} linhas)")

if __name__ == "__main__":
    main()
