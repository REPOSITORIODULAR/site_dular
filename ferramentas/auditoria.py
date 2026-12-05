# Auditoria estática do site gerado em dist/: SEO, acessibilidade básica, links, âncoras, ids e peso dos arquivos.
# Uso: node build.mjs && python3 ferramentas/auditoria.py   (sai com código 1 se achar erro)
import os, re, sys, json
from html.parser import HTMLParser

DIST = "dist"
VAZIOS = {"img", "input", "br", "meta", "link", "hr", "source", "path", "circle", "rect", "line"}

class Pagina(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.imgs, self.h, self.campos, self.rotulos = [], [], [], [], [], set()
        self.meta, self.title, self.pilha, self.botoes, self.ld, self.lang = {}, "", [], [], [], ""
        self._txt, self._em = None, None
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html": self.lang = a.get("lang", "")
        if "id" in a: self.ids.append(a["id"])
        if tag == "meta": self.meta[a.get("name") or a.get("property") or ""] = a.get("content", "")
        if tag == "link" and a.get("rel") == "canonical": self.meta["canonical"] = a.get("href", "")
        if tag == "a": self.links.append(a); self._em = ("a", a, []);
        if tag == "button": self._em = ("button", a, [])
        if tag == "img": self.imgs.append(a)
        if tag == "img" and self._em and a.get("alt"): self._em[2].append(a["alt"])
        if tag == "svg" and self._em and a.get("aria-label"): self._em[2].append(a["aria-label"])
        if tag in ("h1", "h2", "h3", "h4"): self._txt = [tag, ""]
        if tag in ("input", "select", "textarea") and a.get("type") not in ("hidden", "submit"): self.campos.append(a)
        if tag == "label" and a.get("for"): self.rotulos.add(a["for"])
        if tag == "label": self.pilha.append("label")
        if tag == "title": self._txt = ["title", ""]
        if tag == "script" and a.get("type") == "application/ld+json": self._txt = ["ld", ""]
    def handle_endtag(self, tag):
        if tag in ("h1", "h2", "h3", "h4") and self._txt and self._txt[0] == tag: self.h.append((tag, self._txt[1].strip())); self._txt = None
        if tag == "title" and self._txt: self.title = self._txt[1].strip(); self._txt = None
        if tag == "script" and self._txt and self._txt[0] == "ld": self.ld.append(self._txt[1]); self._txt = None
        if tag in ("a", "button") and self._em and self._em[0] == tag:
            nome = " ".join(self._em[2]).strip() or self._em[1].get("aria-label", "") or self._em[1].get("title", "")
            if not nome: self.botoes.append((tag, self._em[1].get("href") or self._em[1].get("class") or "?"))
            self._em = None
        if tag == "label" and self.pilha: self.pilha.pop()
    def handle_data(self, d):
        if self._txt: self._txt[1] += d
        if self._em and d.strip(): self._em[2].append(d.strip())

def paginas():
    for raiz, _, arqs in os.walk(DIST):
        for a in arqs:
            if a.endswith(".html"): yield os.path.join(raiz, a)

erros, avisos, resumo = [], [], []
todas = {}
for arq in sorted(paginas()):
    p = Pagina(); html = open(arq, encoding="utf8").read(); p.feed(html)
    url = "/" + os.path.relpath(arq, DIST).replace("index.html", "").replace(os.sep, "/")
    todas[url] = p
for url, p in todas.items():
    e = lambda t: erros.append(f"{url}: {t}")
    w = lambda t: avisos.append(f"{url}: {t}")
    if p.lang != "pt-BR": e("lang ausente ou diferente de pt-BR")
    if not p.title: e("sem <title>")
    elif len(p.title) > 65: w(f"title com {len(p.title)} caracteres")
    fora = "noindex" in p.meta.get("robots", "")  # páginas fora do índice não levam canonical nem og:url
    d = p.meta.get("description", "")
    if not d: e("sem meta description")
    elif not fora and not 50 <= len(d) <= 165: w(f"description com {len(d)} caracteres")
    if "viewport" not in p.meta: e("sem viewport")
    if not fora and not p.meta.get("canonical"): e("sem canonical")
    for og in ("og:title", "og:description") + (() if fora else ("og:url",)):
        if og not in p.meta: w(f"sem {og}")
    if "og:image" not in p.meta: w("sem og:image (imagem de compartilhamento)")
    h1 = [t for t in p.h if t[0] == "h1"]
    if len(h1) != 1: e(f"{len(h1)} títulos h1")
    nivel = 0
    for tag, txt in p.h:
        n = int(tag[1])
        if nivel and n > nivel + 1: w(f"salto de título: h{nivel} para {tag} ({txt[:30]})")
        nivel = n
    rep = sorted({i for i in p.ids if p.ids.count(i) > 1})
    if rep: e("ids repetidos: " + ", ".join(rep))
    for im in p.imgs:
        if "alt" not in im: e("imagem sem alt: " + im.get("src", "?"))
        if not im.get("width") or not im.get("height"): w("imagem sem largura/altura: " + im.get("src", "?"))
        src = im.get("src", "")
        if src.startswith("/") and not os.path.exists(DIST + src): e("imagem não existe: " + src)
    for c in p.campos:
        if c.get("id") not in p.rotulos and not c.get("aria-label") and c.get("name") not in ("consentimento", "site") and c.get("type") != "number": e("campo sem rótulo: " + (c.get("id") or c.get("name") or "?"))
    for tag, onde in p.botoes: e(f"{tag} sem nome acessível: {onde}")
    for a in p.links:
        h = a.get("href")
        if h is None: continue
        if h.startswith("tel:") and not re.fullmatch(r"tel:\+55\d{10,11}", h): e("telefone fora do padrão: " + h)
        if a.get("target") == "_blank" and "noopener" not in (a.get("rel") or ""): e("target=_blank sem rel=noopener: " + h)
        if h.startswith("/"):
            caminho, _, anc = h.partition("#")
            alvo = DIST + caminho + ("index.html" if caminho.endswith("/") else "")
            if not os.path.exists(alvo): e("link quebrado: " + h)
            elif anc and caminho in todas and anc not in todas[caminho].ids: e("âncora não existe: " + h)
        elif h.startswith("#") and len(h) > 1 and h[1:] not in p.ids: e("âncora não existe na página: " + h)
    for bloco in p.ld:
        try: json.loads(bloco)
        except Exception as ex: e("JSON-LD inválido: " + str(ex)[:60])

# sitemap e robots
sm = open(DIST + "/sitemap.xml", encoding="utf8").read() if os.path.exists(DIST + "/sitemap.xml") else ""
if not sm: erros.append("sem sitemap.xml")
fora = [u for u in todas if u not in ("/404.html", "/representante/") and (u + "</loc>") not in sm]
if fora: erros.append("fora do sitemap: " + ", ".join(fora))
if not os.path.exists(DIST + "/robots.txt"): erros.append("sem robots.txt")

# pesos
def kb(p): return round(os.path.getsize(p) / 1024)
pesos = {"site.css": kb(DIST + "/assets/site.css")}
for js in ("site.js", "imersao.js", "produtos.js", "mapa.js"): pesos[js] = kb(DIST + "/assets/" + js)
imgs = sorted(((kb(os.path.join(DIST, "assets/img", f)), f) for f in os.listdir(DIST + "/assets/img")), reverse=True)
html_kb = sorted(((kb(DIST + u + ("index.html" if u.endswith("/") else "")), u) for u in todas), reverse=True)
print(json.dumps({
    "paginas": len(todas), "erros": len(erros), "avisos": len(avisos),
    "pesos_kb": pesos, "imagens": {"total_kb": sum(k for k, _ in imgs), "quantidade": len(imgs), "maiores": imgs[:4]},
    "html_maiores_kb": html_kb[:3], "docs_mb": round(sum(os.path.getsize(os.path.join(DIST, "assets/docs", f)) for f in os.listdir(DIST + "/assets/docs")) / 1048576, 1) if os.path.isdir(DIST + "/assets/docs") else 0,
}, ensure_ascii=False))
for t in erros: print("ERRO  ", t)
vistos = {}
for t in avisos:
    chave = t.split(": ", 1)[1].split(" (")[0][:40]; vistos.setdefault(chave, []).append(t.split(": ", 1)[0])
for chave, onde in vistos.items(): print("AVISO ", chave, "→", len(onde), "página(s), ex.:", onde[0])
sys.exit(1 if erros else 0)
