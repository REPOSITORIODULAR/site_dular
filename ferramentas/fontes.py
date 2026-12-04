# Gera os arquivos da Poppins que o site serve por conta própria (sem pedir nada ao Google Fonts).
# A Poppins é distribuída sob a SIL Open Font License 1.1, que permite hospedar os arquivos no próprio site.
# Uso: python3 ferramentas/fontes.py pasta/com/os/Poppins-*.ttf
# Saída: assets/fontes/poppins-<peso>.woff, só com os caracteres do português e a pontuação usada no site.
import sys, os
from fontTools import subset
from fontTools.ttLib import TTFont

PESOS = {"Light": 300, "Regular": 400, "Medium": 500, "Bold": 700}
FAIXAS = [(0x20, 0x7E), (0xA0, 0xFF), (0x131, 0x131), (0x152, 0x153), (0x2013, 0x2014), (0x2018, 0x201A), (0x201C, 0x201E),
          (0x2022, 0x2022), (0x2026, 0x2026), (0x2030, 0x2030), (0x2039, 0x203A), (0x20AC, 0x20AC), (0x2122, 0x2122), (0x2212, 0x2212)]
unicodes = [c for a, b in FAIXAS for c in range(a, b + 1)]
pasta = sys.argv[1]
for nome, peso in PESOS.items():
    fonte = TTFont(os.path.join(pasta, f"Poppins-{nome}.ttf"))
    opcoes = subset.Options(); opcoes.layout_features = ["kern", "liga", "locl", "mark", "mkmk", "ccmp"]; opcoes.name_IDs = [0, 1, 2, 13, 14]; opcoes.flavor = "woff"; opcoes.with_zopfli = False
    s = subset.Subsetter(opcoes); s.populate(unicodes=unicodes); s.subset(fonte)
    fonte.flavor = "woff"; destino = f"assets/fontes/poppins-{peso}.woff"; fonte.save(destino)
    print(destino, os.path.getsize(destino), "bytes")
