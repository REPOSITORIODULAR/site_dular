# Gera o mapa de base que vai dentro do próprio site (assets/mapa/base.json, municipios.json, sedes.json e area.json).
# Ele aparece onde o mapa de ruas não pode ser carregado (a prévia de aprovação) e serve de reserva no site publicado.
#
# Fontes, todas de uso livre:
#   - Natural Earth (domínio público): países, estados, rodovias, rios, lagos, áreas urbanas e cidades.
#     github.com/nvkelso/natural-earth-vector, pasta geojson: ne_50m_admin_0_countries, ne_50m_admin_1_states_provinces,
#     ne_10m_roads, ne_10m_rivers_lake_centerlines, ne_10m_lakes, ne_10m_urban_areas, ne_10m_populated_places_simple
#   - Malha municipal do IBGE para MG e ES: github.com/tbrugz/geodata-br (geojs-31-mun.json e geojs-32-mun.json)
#   - Sedes municipais (IBGE): github.com/kelvins/municipios-brasileiros (csv/municipios.csv)
# Uso: python3 ferramentas/mapa_base.py pasta/com/os/arquivos   (rode depois de ferramentas/lojas.py)
import sys, os, json, csv, math, collections, unicodedata

AREA = (-53.5, -25.3, -38.3, -12.8)        # oeste, sul, leste, norte: Minas, Espírito Santo e a vizinhança
CONTINENTE = (-82.0, -56.0, -30.0, 13.5)   # América do Sul, para o contexto
ATENDIDOS = ("MG", "ES")

def sem(s): return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().upper()
def ler(pasta, nome): return json.load(open(os.path.join(pasta, nome), encoding="utf8"))
def toca(cx, a): return cx[2] >= a[0] and cx[0] <= a[2] and cx[3] >= a[1] and cx[1] <= a[3]
def caixa(pts): xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; return (min(xs), min(ys), max(xs), max(ys))
def arred(pts, casas):
    saida = []
    for p in pts:
        q = (round(p[0], casas), round(p[1], casas))
        if not saida or saida[-1] != q: saida.append(q)
    return saida

def dp(pts, tol):
    """Douglas-Peucker sem recursão; mantém as pontas."""
    n = len(pts)
    if n < 3: return list(pts)
    fica = [False] * n; fica[0] = fica[-1] = True; pilha = [(0, n - 1)]
    while pilha:
        a, b = pilha.pop(); ax, ay = pts[a]; bx, by = pts[b]; dx, dy = bx - ax, by - ay; d2 = dx * dx + dy * dy; pior, onde = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if d2 == 0: d = math.hypot(px - ax, py - ay)
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / d2)); d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if d > pior: pior, onde = d, i
        if pior > tol: fica[onde] = True; pilha.append((a, onde)); pilha.append((onde, b))
    return [p for p, f in zip(pts, fica) if f]

def aneis_de(geom):
    if geom["type"] == "Polygon": return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon": return geom["coordinates"]
    return []
def linhas_de(geom):
    if geom["type"] == "LineString": return [geom["coordinates"]]
    if geom["type"] == "MultiLineString": return geom["coordinates"]
    return []

def simplificar_malha(itens, tol, casas=4):
    """itens: lista de (propriedades, [polígono=[anéis]]). Simplifica cada divisa uma vez só, para os vizinhos continuarem encaixados."""
    todos = []
    for _, polis in itens:
        for poli in polis:
            for anel in poli:
                pts = arred(anel, casas)
                if len(pts) > 1 and pts[0] == pts[-1]: pts = pts[:-1]
                todos.append(pts)
    vizinhos = collections.defaultdict(set)
    for pts in todos:
        n = len(pts)
        for i, p in enumerate(pts): vizinhos[p].add(pts[i - 1]); vizinhos[p].add(pts[(i + 1) % n])
    nos = {p for p, s in vizinhos.items() if len(s) != 2}
    feitos = {}
    def arco(pts):
        k = tuple(pts); r = tuple(reversed(pts)); canon = min(k, r)
        if canon not in feitos: feitos[canon] = dp(list(canon), tol)
        return feitos[canon] if canon == k else feitos[canon][::-1]
    def anel_simples(pts):
        onde = [i for i, p in enumerate(pts) if p in nos]
        if not onde:
            fechado = dp(pts + [pts[0]], tol)
            return fechado if len(fechado) >= 4 else None
        pts = pts[onde[0]:] + pts[:onde[0]]; onde = [i - onde[0] for i in onde] + [len(pts)]
        saida = []
        for a, b in zip(onde, onde[1:]):
            trecho = pts[a:b] + [pts[b % len(pts)]]
            s = arco(trecho); saida.extend(s[:-1])
        saida.append(saida[0])
        return saida if len(saida) >= 4 else None
    k = 0; resultado = []
    for props, polis in itens:
        novos = []
        for poli in polis:
            aneis = []
            for j, _ in enumerate(poli):
                s = anel_simples(todos[k]); k += 1
                if s is None:
                    if j == 0: aneis = None
                    continue
                if aneis is not None: aneis.append([list(p) for p in s])
            if aneis: novos.append(aneis)
        if novos: resultado.append((props, novos))
    return resultado

def colecao(feicoes): return {"type": "FeatureCollection", "features": feicoes}
def feicao(geom, props): return {"type": "Feature", "properties": props, "geometry": geom}
def poligono(polis): return {"type": "Polygon", "coordinates": polis[0]} if len(polis) == 1 else {"type": "MultiPolygon", "coordinates": polis}

def main():
    if len(sys.argv) < 2: sys.exit(__doc__ or "uso: mapa_base.py pasta")
    P = sys.argv[1]
    lojas = json.load(open("assets/lojas.json", encoding="utf8"))
    com_loja = {(sem(c[0]), c[1]): c[4] for c in lojas["c"]}

    # ---- Países (contexto) ----
    paises, rot_paises = [], []
    for f in ler(P, "ne_50m_admin_0.geojson")["features"]:
        pr = f["properties"]; polis = []
        for poli in aneis_de(f["geometry"]):
            if not toca(caixa(poli[0]), CONTINENTE): continue
            aneis = [[list(p) for p in a] + ([list(a[0])] if a[0] != a[-1] else []) for a in (arred(an, 2) for an in poli) if len(a) >= 3]
            if aneis and len(aneis[0]) >= 4: polis.append(aneis)
        if not polis: continue
        br = pr.get("ADM0_A3") == "BRA"
        paises.append(feicao(poligono(polis), {"br": 1} if br else {}))
        if not br and pr.get("CONTINENT") == "South America" and pr.get("LABEL_X") is not None:
            rot_paises.append(feicao({"type": "Point", "coordinates": [round(pr["LABEL_X"], 2), round(pr["LABEL_Y"], 2)]}, {"n": pr.get("NAME_PT") or pr["NAME"], "t": "pais"}))

    # ---- Estados do Brasil ----
    estados, rot_estados = [], []
    for f in ler(P, "ne_50m_admin_1.geojson")["features"]:
        pr = f["properties"]
        if pr.get("iso_a2") != "BR": continue
        polis = [[[list(p) for p in arred(an, 3)] for an in poli] for poli in aneis_de(f["geometry"])]
        uf = pr["postal"]; a = 1 if uf in ATENDIDOS else 0
        estados.append(feicao(poligono(polis), {"uf": uf, "a": a}))
        rot_estados.append(feicao({"type": "Point", "coordinates": [round(pr["longitude"], 2), round(pr["latitude"], 2)]}, {"n": pr["name"], "uf": uf, "t": "estado", "a": a}))

    # ---- Rodovias ----
    rodovias = []
    for f in ler(P, "ne_10m_roads.geojson")["features"]:
        g, pr = f["geometry"], f["properties"]
        if not g or pr.get("type") == "Ferry Route": continue
        principal = pr.get("type") == "Major Highway"; nivel = 1 if principal else 2 if (pr.get("scalerank") or 9) <= 7 else 3
        for linha in linhas_de(g):
            cx = caixa(linha)
            perto = toca(cx, AREA)
            if not perto and not (toca(cx, CONTINENTE) and pr.get("sov_a3") == "BRA" and (principal or (pr.get("scalerank") or 9) <= 4)): continue
            pts = dp(arred(linha, 3), 0.004 if perto else 0.02)
            if len(pts) >= 2: rodovias.append(feicao({"type": "LineString", "coordinates": [list(p) for p in pts]}, {"t": nivel}))

    # ---- Rios e lagos ----
    rios, lagos = [], []
    for f in ler(P, "ne_10m_rivers.geojson")["features"]:
        g, pr = f["geometry"], f["properties"]
        if not g: continue
        for linha in linhas_de(g):
            cx = caixa(linha); perto = toca(cx, AREA)
            if not perto and not (toca(cx, CONTINENTE) and (pr.get("scalerank") or 9) <= 4): continue
            pts = dp(arred(linha, 3), 0.004 if perto else 0.03)
            if len(pts) >= 2: rios.append(feicao({"type": "LineString", "coordinates": [list(p) for p in pts]}, {"r": int(pr.get("scalerank") or 9)}))
    for f in ler(P, "ne_10m_lakes.geojson")["features"]:
        g = f["geometry"]
        if not g: continue
        polis = []
        for poli in aneis_de(g):
            if not toca(caixa(poli[0]), (-62, -34, -34, -2)): continue
            aneis = [a for a in (dp(arred(an, 3), 0.003) for an in poli) if len(a) >= 4]
            if aneis: polis.append([[list(p) for p in a] for a in aneis])
        if polis: lagos.append(feicao(poligono(polis), {}))

    # ---- Manchas urbanas ----
    urbano = []
    for f in ler(P, "ne_10m_urban.geojson")["features"]:
        g = f["geometry"]
        if not g: continue
        for poli in aneis_de(g):
            if not toca(caixa(poli[0]), AREA): continue
            a = dp(arred(poli[0], 3), 0.003)
            if len(a) >= 4: urbano.append(feicao({"type": "Polygon", "coordinates": [[list(p) for p in a]]}, {}))

    # ---- Cidades de contexto (fora de MG e ES) ----
    contexto = []
    for f in ler(P, "ne_10m_places.geojson")["features"]:
        pr = f["properties"]; lon, lat = f["geometry"]["coordinates"][:2]
        if not toca((lon, lat, lon, lat), CONTINENTE): continue
        brasil = pr.get("adm0name") == "Brazil"
        if brasil and sem(pr.get("adm1name")) in ("MINAS GERAIS", "ESPIRITO SANTO"): continue
        capital = (pr.get("featurecla") or "").startswith("Admin-0 capital"); rank = pr.get("scalerank") or 9
        if not (capital or (brasil and rank <= 6) or rank <= 2): continue
        contexto.append(feicao({"type": "Point", "coordinates": [round(lon, 2), round(lat, 2)]}, {"n": pr.get("name"), "t": "cidade", "p": int(rank), "f": 1}))

    # ---- Sedes municipais de MG e ES ----
    pop = {}
    for f in ler(P, "ne_10m_places.geojson")["features"]:
        pr = f["properties"]
        if pr.get("adm0name") == "Brazil": pop[sem(pr.get("name"))] = pr.get("pop_max") or 0
    sedes = []
    cod_uf = {"31": "MG", "32": "ES"}
    for r in csv.DictReader(open(os.path.join(P, "municipios.csv"), encoding="utf-8-sig")):
        uf = cod_uf.get(r["codigo_uf"])
        if not uf: continue
        n = com_loja.get((sem(r["nome"]), uf), 0); hab = pop.get(sem(r["nome"]), 0)
        # ordem de entrada dos nomes no mapa: capitais, cidades com loja (mais lojas primeiro), depois as outras
        ordem = 0 if r["capital"] == "1" else 1 if n >= 15 else 2 if n >= 3 or hab >= 150000 else 3 if n or hab >= 50000 else 4
        sedes.append([r["nome"], uf, round(float(r["longitude"]), 3), round(float(r["latitude"]), 3), int(r["codigo_ibge"]), ordem])

    base = {"paises": colecao(paises), "estados": colecao(estados), "rodovias": colecao(rodovias), "rios": colecao(rios), "lagos": colecao(lagos),
            "urbano": colecao(urbano), "rotulos": colecao(rot_paises + rot_estados + contexto)}
    os.makedirs("assets/mapa", exist_ok=True)
    json.dump(base, open("assets/mapa/base.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    # Todas as sedes municipais de MG e ES: [nome, UF, longitude, latitude, código do IBGE, ordem do nome no mapa]. Serve à busca e aos nomes do mapa.
    sedes.sort(key=lambda x: (x[5], sem(x[0])))
    json.dump(sedes, open("assets/mapa/sedes.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    # Só os estados atendidos: usado para realçar a área no mapa de ruas, sem precisar do arquivo inteiro.
    json.dump(colecao([f for f in estados if f["properties"]["a"]]), open("assets/mapa/area.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))

    # ---- Municípios de MG e ES (divisas encaixadas) ----
    itens = []
    for arq, uf in (("mg-mun.json", "MG"), ("es-mun.json", "ES")):
        for f in ler(P, arq)["features"]:
            # Nesta malha as ilhas vêm como anéis soltos do mesmo polígono: cada anel vira um polígono próprio.
            itens.append(({"id": int(f["properties"]["id"]), "n": f["properties"]["name"], "uf": uf}, [[anel] for poli in aneis_de(f["geometry"]) for anel in poli]))
    antes = sum(len(a) for _, polis in itens for poli in polis for a in poli)
    malha = simplificar_malha(itens, 0.0035, 4)
    depois = sum(len(a) for _, polis in malha for poli in polis for a in poli)
    mun = colecao([{"type": "Feature", "id": pr["id"], "properties": pr, "geometry": poligono([[[[round(x, 3), round(y, 3)] for x, y in an] for an in poli] for poli in polis])} for pr, polis in malha])
    json.dump(mun, open("assets/mapa/municipios.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))

    for nome in ("base.json", "municipios.json", "area.json", "sedes.json"):
        print(f"assets/mapa/{nome}: {os.path.getsize('assets/mapa/' + nome) // 1024} KB")
    print({k: len(v["features"]) for k, v in base.items()}, "| sedes:", len(sedes), "| municípios:", len(mun["features"]), f"({antes} pontos -> {depois})")

if __name__ == "__main__":
    main()
