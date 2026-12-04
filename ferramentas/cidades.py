# Gera assets/cidades.json a partir da planilha de clientes (Parceiros.xls, no Drive da DULAR).
# Nenhum nome de cliente vai para o site (a planilha tem pessoas físicas e CPF) e nenhuma contagem por cidade ou estado:
# o arquivo público leva só o nome da cidade, a UF, um porte de 1 a 6 (para o tamanho do ponto no mapa) e a posição aproximada.
# Uso: python3 ferramentas/cidades.py caminho/Parceiros.xls
import sys, re, json, unicodedata, collections, xlrd

def chave(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z ]", " ", s).split()

TROCAS = {"sao": "São", "joao": "João", "jose": "José", "antonio": "Antônio", "conceicao": "Conceição", "sebastiao": "Sebastião",
          "ribeirao": "Ribeirão", "tres": "Três", "coracoes": "Corações", "goncalo": "Gonçalo", "paraiso": "Paraíso", "corrego": "Córrego",
          "pocos": "Poços", "itauna": "Itaúna", "sabara": "Sabará", "ibirite": "Ibirité", "igarape": "Igarapé", "uberlandia": "Uberlândia",
          "divinopolis": "Divinópolis", "brasilia": "Brasília", "teofilo": "Teófilo", "manhuacu": "Manhuaçu", "bocaiuva": "Bocaiúva",
          "guanhaes": "Guanhães", "andre": "André", "romao": "Romão", "vicosa": "Viçosa", "araxa": "Araxá", "itajuba": "Itajubá",
          "varzea": "Várzea", "agua": "Água", "aguas": "Águas", "vitoria": "Vitória", "goiania": "Goiânia", "florianopolis": "Florianópolis",
          "belem": "Belém", "ceu": "Céu", "capitao": "Capitão", "espirito": "Espírito", "gloria": "Glória", "patrocinio": "Patrocínio",
          "sant": "Sant", "paracatu": "Paracatu", "jequitai": "Jequitaí", "jaiba": "Jaíba", "matipo": "Matipó", "nanuque": "Nanuque",
          "almenara": "Almenara", "aracuai": "Araçuaí", "itaobim": "Itaobim", "medina": "Medina", "pompeu": "Pompéu", "abaete": "Abaeté",
          "itabirito": "Itabirito", "congonhas": "Congonhas", "lafaiete": "Lafaiete", "uba": "Ubá", "muriae": "Muriaé", "cataguases": "Cataguases",
          "timoteo": "Timóteo", "guaxupe": "Guaxupé", "passos": "Passos", "alfenas": "Alfenas", "lavras": "Lavras", "itapecerica": "Itapecerica",
          "claudio": "Cláudio", "formiga": "Formiga", "piumhi": "Piumhi", "unai": "Unaí", "joaquim": "Joaquim", "maringa": "Maringá",
          "jundiai": "Jundiaí", "taubate": "Taubaté", "osasco": "Osasco", "maua": "Mauá", "embu": "Embu", "carapicuiba": "Carapicuíba",
          "niteroi": "Niterói", "nova": "Nova", "iguacu": "Iguaçu", "macae": "Macaé", "goncalves": "Gonçalves", "inacio": "Inácio",
          "estevao": "Estêvão", "domingos": "Domingos", "simao": "Simão", "tome": "Tomé", "luis": "Luís", "mario": "Mário", "caete": "Caeté",
          "januaria": "Januária", "para": "Pará", "itaborai": "Itaboraí", "jacarei": "Jacareí", "sumare": "Sumaré", "avare": "Avaré"}
MINUSC = {"de", "da", "do", "das", "dos", "e", "d"}

def bonito(tokens):
    out = []
    for i, t in enumerate(tokens):
        if t in MINUSC and i: out.append(t)
        else: out.append(TROCAS.get(t, t.capitalize()))
    return " ".join(out)

# Coordenadas aproximadas (lat, lon) das principais cidades, para o mapa de pontos.
COORD = {"belo horizonte mg": (-19.92, -43.94), "contagem mg": (-19.93, -44.05), "ribeirao das neves mg": (-19.77, -44.09), "sao paulo sp": (-23.55, -46.63),
         "betim mg": (-19.97, -44.20), "montes claros mg": (-16.73, -43.86), "santa luzia mg": (-19.77, -43.85), "sete lagoas mg": (-19.47, -44.25),
         "vespasiano mg": (-19.69, -43.92), "nova lima mg": (-19.99, -43.85), "curvelo mg": (-18.76, -44.43), "sabara mg": (-19.89, -43.81),
         "ibirite mg": (-20.02, -44.06), "lagoa santa mg": (-19.63, -43.89), "juiz de fora mg": (-21.76, -43.35), "ipatinga mg": (-19.47, -42.54),
         "uberlandia mg": (-18.92, -48.28), "brasilia de minas mg": (-16.21, -44.43), "itabira mg": (-19.62, -43.23), "divinopolis mg": (-20.14, -44.89),
         "esmeraldas mg": (-19.76, -44.31), "governador valadares mg": (-18.85, -41.95), "caratinga mg": (-19.79, -42.14), "joao monlevade mg": (-19.81, -43.17),
         "pirapora mg": (-17.35, -44.94), "sao francisco mg": (-15.95, -44.86), "guarulhos sp": (-23.46, -46.53), "curitiba pr": (-25.43, -49.27),
         "coronel fabriciano mg": (-19.52, -42.63), "ribeirao preto sp": (-21.18, -47.81), "januaria mg": (-15.49, -44.36), "brumadinho mg": (-20.14, -44.20),
         "diamantina mg": (-18.24, -43.60), "conselheiro lafaiete mg": (-20.66, -43.79), "sarzedo mg": (-20.04, -44.14), "para de minas mg": (-19.86, -44.61),
         "manhuacu mg": (-20.26, -42.03), "varginha mg": (-21.55, -45.43), "uberaba mg": (-19.75, -47.93), "barueri sp": (-23.51, -46.88),
         "corinto mg": (-18.38, -44.46), "turmalina mg": (-17.29, -42.73), "rio de janeiro rj": (-22.91, -43.17), "caete mg": (-19.88, -43.67),
         "matozinhos mg": (-19.56, -44.08), "serra es": (-20.13, -40.31), "teofilo otoni mg": (-17.86, -41.51), "mariana mg": (-20.38, -43.42),
         "sorocaba sp": (-23.50, -47.46), "ouro preto mg": (-20.39, -43.50), "pedro leopoldo mg": (-19.62, -44.04), "barbacena mg": (-21.23, -43.77),
         "campinas sp": (-22.91, -47.06), "joinville sc": (-26.30, -48.85), "pouso alegre mg": (-22.23, -45.94), "vitoria es": (-20.32, -40.34),
         "vila velha es": (-20.33, -40.29), "cariacica es": (-20.26, -40.42), "porto alegre rs": (-30.03, -51.23), "florianopolis sc": (-27.60, -48.55),
         "salvador ba": (-12.97, -38.50), "goiania go": (-16.69, -49.26), "brasilia df": (-15.79, -47.88), "natal rn": (-5.79, -35.21),
         "recife pe": (-8.05, -34.88), "fortaleza ce": (-3.73, -38.52), "belem pa": (-1.46, -48.50), "palmas to": (-10.18, -48.33),
         "campo grande ms": (-20.44, -54.65), "santo andre sp": (-23.66, -46.53), "sao bernardo do campo sp": (-23.69, -46.56), "diadema sp": (-23.69, -46.62),
         "osasco sp": (-23.53, -46.79), "santos sp": (-23.96, -46.33), "sao jose dos campos sp": (-23.18, -45.88), "londrina pr": (-23.31, -51.16),
         "maringa pr": (-23.42, -51.94), "itauna mg": (-20.07, -44.58), "pocos de caldas mg": (-21.79, -46.56), "patos de minas mg": (-18.58, -46.52),
         "lavras mg": (-21.25, -45.00), "itajuba mg": (-22.43, -45.45), "muriae mg": (-21.13, -42.37), "uba mg": (-21.12, -42.94),
         "araxa mg": (-19.59, -46.94), "passos mg": (-20.72, -46.61), "vicosa mg": (-20.75, -42.88), "timoteo mg": (-19.58, -42.64),
         "paracatu mg": (-17.22, -46.87), "unai mg": (-16.36, -46.91), "janauba mg": (-15.80, -43.31), "almenara mg": (-16.18, -40.69),
         "itabirito mg": (-20.25, -43.80), "congonhas mg": (-20.50, -43.86), "igarape mg": (-20.07, -44.30), "mateus leme mg": (-19.99, -44.43),
         "sao joaquim de bicas mg": (-20.05, -44.27), "bocaiuva mg": (-17.11, -43.81), "capelinha mg": (-17.69, -42.52), "guanhaes mg": (-18.77, -42.93),
         "itamarandiba mg": (-17.86, -42.86), "linhares es": (-19.39, -40.07), "colatina es": (-19.54, -40.63), "cachoeiro de itapemirim es": (-20.85, -41.11),
         "niteroi rj": (-22.88, -43.10), "blumenau sc": (-26.92, -49.07), "caxias do sul rs": (-29.17, -51.18), "anapolis go": (-16.33, -48.95),
         "feira de santana ba": (-12.27, -38.97), "vitoria da conquista ba": (-14.86, -40.84), "mossoro rn": (-5.19, -37.34)}

sh = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)
tot = collections.Counter(); nomes = collections.defaultdict(collections.Counter); clientes = set()
for r in range(sh.nrows):
    n, c = str(sh.cell_value(r, 0)).strip(), str(sh.cell_value(r, 1)).strip()
    m = re.match(r"^(.*) - ([A-Z]{2})$", c)
    if not n or not m: continue
    tk = chave(m.group(1)); k = (" ".join(tk), m.group(2))
    if k[0] == "sao bernardo campo": k = ("sao bernardo do campo", k[1]); tk = k[0].split()
    tot[k] += 1; clientes.add(n)
    orig = m.group(1).strip()
    if orig != orig.upper() and any(ord(ch) > 127 for ch in orig): nomes[k][orig] += 1
cid = []
for (k, uf), q in tot.most_common():
    nome = nomes[(k, uf)].most_common(1)[0][0] if nomes[(k, uf)] else bonito(k.split())
    ll = COORD.get(k + " " + uf.lower())
    porte = 1 + sum(q >= n for n in (5, 20, 100, 400, 1000))
    cid.append([nome, uf, porte] + ([round(ll[1], 2), round(ll[0], 2)] if ll else []))
ufs = collections.Counter()
for (k, uf), q in tot.items(): ufs[uf] += q
json.dump({"clientes": len(clientes) // 100 * 100, "cidades": len(cid), "estados": len(ufs), "uf": [u for u, _ in ufs.most_common()], "c": cid},
          open("assets/cidades.json", "w"), ensure_ascii=False, separators=(",", ":"))
com = sum(1 for c in cid if len(c) > 3)
print("clientes", len(clientes), "cidades", len(cid), "estados", len(ufs), "com coordenada", com)
print([c[0] for c in cid[:40]])
