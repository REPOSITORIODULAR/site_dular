// Carrega o MapLibre GL JS como módulo e avisa a página (assets/mapa.js) quando ele estiver pronto.
import * as ml from "./maplibre-gl.js";
ml.setWorkerUrl(new URL("./maplibre-gl-worker.js", import.meta.url).href);
window.DULAR_ML = ml;
window.dispatchEvent(new Event("dular:ml"));
