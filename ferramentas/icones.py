# Gera os ícones do site (favicon e ícones de aplicativo) a partir do símbolo da marca: a casinha e o sol.
# A geometria e as cores vêm do Manual de Marca DULAR (página "O símbolo"), que prevê o uso do símbolo sozinho
# como favicon, nas cores originais. O fundo branco mantém o símbolo legível em abas claras e escuras e no
# recorte redondo que o Google aplica nos resultados de busca.
# Uso: python3 ferramentas/icones.py   (precisa do rsvg-convert e do Pillow; saída na pasta raiz/, que a geração copia para a raiz do site)
import io, os, subprocess, sys
from PIL import Image

VERMELHO, AMARELO = "#E73337", "#FFCC29"
CASA = [(30, 96), (30, 60), (57, 38), (84, 60), (84, 96)]
SOL = (78, 34, 13)
RAIOS = [((78, 8), (78, 15)), ((97, 15), (92, 20)), ((104, 34), (97, 34)), ((59, 15), (64, 20))]
LADO, DX, DY = 128, -3.75, 12.75      # quadrado de 128 que centraliza o símbolo, com folga para o recorte redondo
SAIDA = "raiz"

def svg(canto):
    """O ícone em SVG. `canto` é o raio do fundo branco na escala de 128 (0 = quadrado cheio, para o iOS arredondar)."""
    casa = "M" + " L".join(f"{x} {y}" for x, y in CASA) + "Z"
    raios = "".join(f"M{x0} {y0}L{x1} {y1}" for (x0, y0), (x1, y1) in RAIOS)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {LADO} {LADO}"><rect width="{LADO}" height="{LADO}" rx="{canto}" fill="#fff"/>'
            f'<g transform="translate({DX} {DY})"><circle cx="{SOL[0]}" cy="{SOL[1]}" r="{SOL[2]}" fill="{AMARELO}"/>'
            f'<path d="{raios}" fill="none" stroke="{AMARELO}" stroke-width="3" stroke-linecap="round"/><path d="{casa}" fill="{VERMELHO}"/></g></svg>\n')

def png(tam, canto):
    try: r = subprocess.run(["rsvg-convert", "-w", str(tam), "-h", str(tam)], input=svg(canto).encode(), capture_output=True, check=True)
    except FileNotFoundError: sys.exit("Instale o rsvg-convert (pacote librsvg2-bin) para gerar os ícones.")
    return Image.open(io.BytesIO(r.stdout)).convert("RGBA")

os.makedirs(SAIDA, exist_ok=True)
open(f"{SAIDA}/favicon.svg", "w", encoding="utf8").write(svg(28))
# O .ico leva três tamanhos (16, 32 e 48), cada um desenhado no próprio tamanho para ficar nítido.
png(48, 28).save(f"{SAIDA}/favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[png(16, 28), png(32, 28)])
png(180, 0).convert("RGB").save(f"{SAIDA}/apple-touch-icon.png")
png(192, 28).save(f"{SAIDA}/icone-192.png")
png(512, 28).save(f"{SAIDA}/icone-512.png")
for f in sorted(os.listdir(SAIDA)): print(f, os.path.getsize(f"{SAIDA}/{f}"), "bytes")
