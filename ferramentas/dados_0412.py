# Atualização de 04/12/2026: fotos por embalagem, documentos em PDF e dados técnicos tirados das fichas e FDS do Drive da DULAR.
# Uso: python3 ferramentas/dados_0412.py <pasta com as fotos recortadas> <pasta com fds/ e fichas/>
import sys, json, os, shutil
from PIL import Image
REC, DRV = sys.argv[1], sys.argv[2]
fotos = json.load(open("data/fotos.json"))
for arq in sorted(os.listdir(REC)):
    if not arq.endswith(".webp"): continue
    shutil.copy(os.path.join(REC, arq), "assets/img/" + arq)
    fotos[arq[:-5]] = list(Image.open("assets/img/" + arq).size)
json.dump(dict(sorted(fotos.items())), open("data/fotos.json", "w"), ensure_ascii=False)

V = lambda f, emb=None, v=None, nota=None: {k: x for k, x in (("f", f), ("emb", emb), ("v", v), ("nota", nota)) if x}
variantes = {
 "agua-sanitaria": [V("agua-sanitaria-1l", "1 L"), V("agua-sanitaria-2l", "2 L"), V("agua-sanitaria-5l", "5 L")],
 "super-cloro": [V("super-cloro-1l", "1 L"), V("super-cloro-2l", "2 L"), V("super-cloro-5l", "5 L")],
 "desinfetante": [V("desinfetante", "2 L", "Floral"), V("desinfetante-floral-5l", "5 L", "Floral"), V("desinfetante-lavanda-5l", "5 L", "Lavanda"),
                  V("desinfetante-capim-limao-5l", "5 L", "Capim-limão"), V("desinfetante-eucalipto-5l", "5 L", "Eucalipto")],
 "amaciante-de-roupas": [V("amaciante-de-roupas", "2 L", "Azul Intenso"), V("amaciante-azul-intenso-5l", "5 L", "Azul Intenso"),
                         V("amaciante-carinho", "2 L", "Carinho"), V("amaciante-carinho-5l", "5 L", "Carinho"),
                         V("amaciante-encanto", "2 L", "Encanto"), V("amaciante-encanto-5l", "5 L", "Encanto"),
                         V("amaciante-tradicional", "2 L", "Tradicional"), V("amaciante-tradicional-5l", "5 L", "Tradicional")],
 "detergente-lava-loucas": [V("detergente-lava-loucas-neutro-5l", "5 L", "Neutro"), V("detergente-lava-loucas-clear-5l", "5 L", "Clear")],
 "limpa-tudo": [V("limpa-tudo-1l", "1 L"), V("limpa-tudo", "5 L")],
 "sabonete-liquido-erva-doce": [V("sabonete-liquido-erva-doce-2l", "2 L"), V("sabonete-liquido-erva-doce-5l", "5 L")],
 "sabonete-liquido-neutro": [V("sabonete-liquido-neutro-2l", "2 L"), V("sabonete-liquido-neutro-5l", "5 L")],
 "sabonete-liquido-pessego": [V("sabonete-liquido-pessego", "2 L")],
 "lava-roupas-liquido": [V("lava-roupas-liquido", "3 L", "Multiblue")],
 "lava-roupas-de-coco": [V("lava-roupas-de-coco", "1 L")],
 "limpa-aluminio": [V("limpa-aluminio", "500 ml")],
 "acido-muriatico": [V("acido-muriatico", "1 L")],
 "limpador-perfumado": [V("limpador-perfumado", "2 L", "Flor de Rubi")],
 "saco-de-lixo": [V("saco-de-lixo", "50 L", "Reforçado", "30 unidades · 63 cm x 80 cm")],
}
json.dump(variantes, open("data/variantes.json", "w"), ensure_ascii=False, indent=1)

# Documentos em PDF (FDS e ficha técnica), copiados do Drive com nome limpo.
os.makedirs("assets/docs", exist_ok=True)
FDS = {"acido-muriatico": "FDS-002", "super-cloro": "FDS-004", "agua-sanitaria": "FDS-007", "desinfetante": "FDS-011", "limpa-aluminio": "FDS-012",
       "amaciante-de-roupas": "FDS-013", "detergente-lava-loucas": "FDS-015", "lava-roupas-liquido": "FDS-016", "lava-roupas-de-coco": "FDS-017",
       "limpador-perfumado": "FDS-018", "limpa-tudo": "FDS-019", "amaciante-concentrado": "FDS-020", "sabonete-liquido-erva-doce": "FDS-021",
       "sabonete-liquido-neutro": "FDS-022", "sabonete-liquido-pessego": "FDS-023"}
FICHAS = {"acido-muriatico": [("acido-muriatico", "")], "agua-sanitaria": [("agua-sanitaria", "")], "amaciante-de-roupas": [("amaciante-de-roupas", "")],
          "desinfetante": [("desinfetante", "")], "detergente-lava-loucas": [("detergente-lava-loucas-neutro", "Neutro"), ("detergente-lava-loucas-clear", "Clear")],
          "lava-roupas-de-coco": [("lava-roupas-de-coco", "")], "lava-roupas-liquido": [("lava-roupas-liquido-multiblue", "Multiblue"), ("lava-roupas-liquido-multigreen", "Multigreen")],
          "limpa-tudo": [("limpa-tudo", "")], "super-cloro": [("super-cloro", "")]}
docs = {}
kb = lambda p: round(os.path.getsize(p) / 1024)
for slug, cod in FDS.items():
    org = [x for x in os.listdir(DRV + "/fds") if x.startswith(cod + "_")][0]
    dst = f"assets/docs/{cod.lower()}-{slug}.pdf"; shutil.copy(f"{DRV}/fds/{org}", dst)
    docs.setdefault(slug, []).append({"tipo": "FDS", "titulo": f"Ficha com Dados de Segurança ({cod})", "arq": os.path.basename(dst), "kb": kb(dst)})
for slug, lista in FICHAS.items():
    for base, versao in lista:
        dst = f"assets/docs/ficha-tecnica-{base}.pdf"; shutil.copy(f"{DRV}/fichas/{base}.pdf", dst)
        docs.setdefault(slug, []).append({"tipo": "Ficha técnica", "titulo": "Ficha técnica" + (f" ({versao})" if versao else ""), "arq": os.path.basename(dst), "kb": kb(dst)})
json.dump(docs, open("data/documentos.json", "w"), ensure_ascii=False, indent=1)

# Dados dos produtos: embalagens conferidas nos rótulos, números da Anvisa e dados técnicos das fichas.
P = json.load(open("data/produtos.json"))
por = {p["slug"]: p for p in P}
por["agua-sanitaria"]["emb"] = ["1 L", "2 L", "5 L"]
por["super-cloro"]["emb"] = ["1 L", "2 L", "5 L"]
por["desinfetante"]["emb"] = ["2 L", "5 L"]; por["desinfetante"]["versoes"] = ["Floral", "Lavanda", "Capim-limão", "Eucalipto"]
por["lava-roupas-de-coco"]["emb"] = ["1 L"]
por["sabonete-liquido-pessego"]["emb"] = ["2 L", "5 L"]
for s, n in (("sabonete-liquido-erva-doce", "25351.345676/2023-75"), ("sabonete-liquido-neutro", "25351.349147/2023-41"), ("sabonete-liquido-pessego", "25351.349054/2023-16"), ("amaciante-concentrado", "25351.163046/2026-27")):
    por[s]["anvisa"] = n; por[s]["reg"] = "Notificação"
T = {
 "agua-sanitaria": {"aspecto": "Líquido límpido", "cor": "Amarelo pardo a esverdeado", "odor": "Característico de cloro", "ativo": "Hipoclorito de sódio, com 2,2 a 2,5% de cloro ativo", "validade": "12 meses"},
 "super-cloro": {"aspecto": "Líquido límpido", "cor": "Amarelo pardo a esverdeado", "odor": "Característico de cloro", "ativo": "Hipoclorito de sódio, com 4,5 a 5,5% de cloro ativo", "validade": "12 meses"},
 "acido-muriatico": {"aspecto": "Líquido límpido", "cor": "Amarelo a amarelo escuro", "odor": "Pungente, característico de ácido clorídrico", "ativo": "Ácido clorídrico, com 13,16 a 14,84% de acidez", "validade": "24 meses"},
 "desinfetante": {"aspecto": "Líquido límpido", "cor": "Conforme a versão", "odor": "Característico de cada versão", "ativo": "Quaternários de amônio, 0,38% p/p", "validade": "24 meses"},
 "amaciante-de-roupas": {"aspecto": "Líquido opaco viscoso", "cor": "Conforme a versão", "odor": "Característico de cada versão", "ativo": "Quaternários de amônio", "validade": "24 meses"},
 "detergente-lava-loucas": {"aspecto": "Líquido límpido viscoso", "cor": "Amarelo (Neutro) e incolor (Clear)", "ph": "6,5 a 7,5", "ativo": "Tensoativo aniônico", "validade": "24 meses"},
 "lava-roupas-liquido": {"aspecto": "Líquido viscoso", "cor": "Azul (Multiblue) e verde (Multigreen)", "ph": "6,5 a 7,5", "ativo": "Tensoativo aniônico", "validade": "24 meses"},
 "lava-roupas-de-coco": {"aspecto": "Líquido viscoso opaco", "cor": "Branco", "ph": "6,5 a 7,5", "ativo": "Tensoativo aniônico", "validade": "24 meses"},
 "limpa-tudo": {"aspecto": "Líquido límpido viscoso", "cor": "Amarelo fluorescente", "ph": "7,5 a 8,2", "validade": "24 meses"},
 "limpa-aluminio": {"aspecto": "Líquido", "cor": "Roxo", "odor": "Característico"},
 "limpador-perfumado": {"aspecto": "Líquido", "cor": "Conforme a fragrância", "odor": "Conforme a fragrância", "ph": "6,0 a 8,0"},
 "amaciante-concentrado": {"aspecto": "Líquido viscoso opaco", "cor": "Branco (Sublime) e azul-escuro (Pétalas de Verão)", "ph": "3,0 a 6,0"},
 "sabonete-liquido-erva-doce": {"aspecto": "Líquido viscoso", "cor": "Verde perolado", "ph": "5,5 a 6,5"},
 "sabonete-liquido-neutro": {"aspecto": "Líquido viscoso", "cor": "Branco perolado", "ph": "5,5 a 6,5"},
 "sabonete-liquido-pessego": {"aspecto": "Líquido viscoso", "cor": "Laranja perolado", "odor": "Pêssego", "ph": "5,5 a 6,5"},
}
S = {  # frases impressas no rótulo
 "agua-sanitaria": ["Cloro ativo", "Elimina bactérias, desinfeta e alveja"],
 "super-cloro": ["Extra forte 5%", "Desinfetante para uso geral e alvejante"],
 "desinfetante": ["3 em 1: limpa, desinfeta e perfuma", "Elimina 99,9% dos germes e bactérias testadas*"],
 "amaciante-de-roupas": ["Com cápsulas de perfume", "Fácil de passar", "5 L rende até 62 lavagens"],
 "limpa-tudo": ["Linha Premium", "Alto poder de limpeza", "1 L rende até 80 litros"],
 "detergente-lava-loucas": ["Eficaz na remoção de gorduras", "Dermatologicamente testado"],
 "lava-roupas-liquido": ["3 L rende até 37 lavagens"],
 "limpador-perfumado": ["Seca rápido"],
 "sabonete-liquido-erva-doce": ["Perolizado", "Dermatologicamente testado"],
 "sabonete-liquido-neutro": ["Perolizado", "Dermatologicamente testado"],
 "sabonete-liquido-pessego": ["Perolizado"],
}
R = {"desinfetante": "*Ação bactericida frente às cepas Salmonella choleraesuis e Staphylococcus aureus, conforme o rótulo."}
D = {  # diluição do rótulo, para a calculadora: ml de produto por litros de água
 "limpa-tudo": {"ml": 50, "litros": 4, "uso": "limpeza geral"},
 "desinfetante": {"ml": 30, "litros": 1, "uso": "limpeza"},
 "agua-sanitaria": {"ml": 200, "litros": 5, "uso": "limpeza geral"},
}
G = {"saco-de-lixo": [["50 L", "Econômico", "50 unidades"], ["50 L", "Reforçado", "30 unidades"], ["100 L", "Econômico", "25 unidades"], ["100 L", "Reforçado", "18 unidades"], ["200 L", "Reforçado", "15 unidades"]]}
for p in P:
    s = p["slug"]
    for k, src in (("tec", T), ("selos", S), ("rodape", R), ("dil", D), ("grade", G)):
        if s in src: p[k] = src[s]
        else: p.pop(k, None)
    p["ficha"] = s in FICHAS
json.dump(P, open("data/produtos.json", "w"), ensure_ascii=False, indent=1)
print(len(fotos), "fotos;", sum(len(v) for v in variantes.values()), "variantes;", sum(len(v) for v in docs.values()), "documentos;", round(sum(d["kb"] for v in docs.values() for d in v) / 1024, 1), "MB")
