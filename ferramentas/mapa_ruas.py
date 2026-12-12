# Gera assets/mapa/ruas.json: as camadas do mapa de ruas (dados do OpenStreetMap no esquema OpenMapTiles)
# com as cores da DULAR. Parte do estilo "positron" do OpenFreeMap (https://tiles.openfreemap.org/styles/positron),
# que por sua vez vem do estilo Positron do OpenMapTiles (BSD 3-Clause; desenho CC-BY 4.0).
# O arquivo leva só as camadas: a fonte dos dados e as letras (Poppins, do próprio site) são definidas em assets/mapa.js.
# Uso: python3 ferramentas/mapa_ruas.py caminho/positron.json
import sys, json

TERRA, AGUA, NOITE = "#0B3186", "#041C52", "#072C78"
NOME = ["coalesce", ["get", "name:pt"], ["get", "name:latin"], ["get", "name"]]
HALO = {"text-halo-color": NOITE, "text-halo-width": 1.3, "text-halo-blur": 0}

CORES = {   # camada -> propriedades de pintura que mudam
    "background": {"background-color": TERRA},
    "park": {"fill-color": "rgba(120,170,255,0.07)"},
    "water": {"fill-color": AGUA},
    "landuse_residential": {"fill-color": "rgba(255,255,255,0.05)", "fill-opacity": 1},
    "landcover_wood": {"fill-color": "rgba(120,170,255,0.05)"},
    "waterway": {"line-color": "#06235F"},
    "building": {"fill-color": "#12409F", "fill-outline-color": "rgba(255,255,255,0.10)"},
    "tunnel_motorway_casing": {"line-color": NOITE}, "tunnel_motorway_inner": {"line-color": "#5F8AE8"},
    "aeroway-taxiway": {"line-color": "rgba(255,255,255,0.12)"}, "aeroway-runway-casing": {"line-color": "rgba(255,255,255,0.12)"},
    "aeroway-area": {"fill-color": "rgba(255,255,255,0.05)"}, "aeroway-runway": {"line-color": "rgba(255,255,255,0.2)"},
    "road_area_pier": {"fill-color": TERRA}, "road_pier": {"line-color": TERRA},
    "highway_path": {"line-color": "#2A55B8"},
    "highway_minor": {"line-color": "#2A55B8", "line-opacity": 1},
    "highway_major_casing": {"line-color": NOITE}, "highway_major_inner": {"line-color": "#4F7FE6"},
    "highway_major_subtle": {"line-color": "#3F6BD0"},
    "highway_motorway_casing": {"line-color": NOITE},
    "highway_motorway_inner": {"line-color": ["interpolate", ["linear"], ["zoom"], 5.8, "#4F7FE6", 6, "#8FB2FF"]},
    "highway_motorway_subtle": {"line-color": "#4F7FE6"},
    "highway_motorway_bridge_casing": {"line-color": NOITE},
    "highway_motorway_bridge_inner": {"line-color": ["interpolate", ["linear"], ["zoom"], 5.8, "#4F7FE6", 6, "#8FB2FF"]},
    "railway_transit": {"line-color": "#2D54AD"}, "railway_transit_dashline": {"line-color": TERRA},
    "railway_service": {"line-color": "#2D54AD"}, "railway_service_dashline": {"line-color": TERRA},
    "railway": {"line-color": "#2D54AD"}, "railway_dashline": {"line-color": TERRA},
    "boundary_3": {"line-color": "rgba(255,255,255,0.4)"}, "boundary_2": {"line-color": "rgba(255,255,255,0.62)"}, "boundary_disputed": {"line-color": "rgba(255,255,255,0.4)"},
}
TEXTOS = {  # camada de nomes -> (cor, fonte)
    "waterway_line_label": ("#6F97EE", "Poppins Regular"), "water_name_point_label": ("#86ABF7", "Poppins Regular"), "water_name_line_label": ("#86ABF7", "Poppins Regular"),
    "highway-name-path": ("rgba(255,255,255,0.5)", "Poppins Regular"), "highway-name-minor": ("rgba(255,255,255,0.62)", "Poppins Regular"),
    "highway-name-major": ("rgba(255,255,255,0.72)", "Poppins Regular"), "airport": ("rgba(255,255,255,0.5)", "Poppins Regular"),
    "label_other": ("rgba(255,255,255,0.55)", "Poppins Regular"), "label_village": ("rgba(255,255,255,0.72)", "Poppins Regular"),
    "label_town": ("rgba(255,255,255,0.86)", "Poppins Regular"), "label_state": ("rgba(255,255,255,0.5)", "Poppins Medium"),
    "label_city": ("#FFFFFF", "Poppins Medium"), "label_city_capital": ("#FFFFFF", "Poppins Bold"),
    "label_country_3": ("rgba(255,255,255,0.75)", "Poppins Medium"), "label_country_2": ("rgba(255,255,255,0.75)", "Poppins Medium"), "label_country_1": ("rgba(255,255,255,0.75)", "Poppins Medium"),
}
FORA = {"landcover_ice_shelf", "landcover_glacier", "highway-shield-non-us", "highway-shield-us-interstate", "road_shield_us"}   # gelo e placas de rodovia (pedem figuras de fora)

def main():
    if len(sys.argv) < 2: sys.exit(__doc__ or "uso: mapa_ruas.py positron.json")
    estilo = json.load(open(sys.argv[1], encoding="utf8"))
    camadas, sem_cor = [], []
    for c in estilo["layers"]:
        if c["id"] in FORA or c.get("source") not in (None, "openmaptiles"): continue
        c = json.loads(json.dumps(c))
        if c["type"] == "symbol":
            cor, fonte = TEXTOS[c["id"]]
            lay = {k: v for k, v in c.get("layout", {}).items() if not k.startswith("icon-") and k not in ("text-offset", "text-anchor")}
            lay["text-field"] = NOME; lay["text-font"] = [fonte]
            c["layout"] = lay
            c["paint"] = {"text-color": cor, **HALO}
        elif c["id"] in CORES: c["paint"] = {**c.get("paint", {}), **CORES[c["id"]]}
        else: sem_cor.append(c["id"])
        camadas.append(c)
    if sem_cor: sys.exit("Camadas sem cor definida (atualize CORES): " + ", ".join(sem_cor))
    json.dump({"camadas": camadas}, open("assets/mapa/ruas.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
    print(f"assets/mapa/ruas.json: {len(camadas)} camadas")

if __name__ == "__main__":
    main()
