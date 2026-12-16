// Monta a prévia de aprovação: todas as páginas de dist/ num único index.html com rotas por #nome.
// Uso: node build.mjs && node previa.mjs  (saída em previa/). Os formulários ficam desligados.
import { readFile, writeFile, mkdir, cp, rm, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
// Na prévia a lista de pontos de venda vai embutida na página: a busca por cidade funciona mesmo se o arquivo demorar.
const LOJAS = JSON.parse(await readFile("assets/lojas.json", "utf8"));
// Descrição da prévia para a busca do Claude (fica logo depois do título).
const BUSCA_CLAUDE = "Prévia navegável do site de uma fábrica de produtos de limpeza: catálogo com página por produto, onde encontrar com mapa interativo e busca por cidade ou CEP, história, trabalhe conosco, contato, biblioteca técnica e portal do representante em modo de demonstração. Visual azul, vermelho e amarelo, com fotos dos frascos. Também chamada de site institucional, protótipo de site ou versão 1 do site.";
// A prévia sai de uma geração própria (PREVIA=1): só ela leva os espaços reservados e os perfis de redes ainda sem endereço.
const FONTE = ".previa-dist";
execFileSync(process.execPath, ["build.mjs"], { env: { ...process.env, PREVIA: "1", OUT: FONTE }, stdio: ["ignore", "ignore", "inherit"] });

const nomeDe = (c) => c === "/" ? "inicio" : c.replace(/^\/|\/$/g, "").replace(/^produtos\/(.+)$/, "produto-$1").replace(/\//g, "-");
async function paginas(dir, base = "/") {
  let lista = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    if (d.isDirectory() && d.name !== "assets") lista = lista.concat(await paginas(path.join(dir, d.name), base + d.name + "/"));
    else if (d.name === "index.html") lista.push([base, path.join(dir, d.name)]);
  }
  return lista;
}
const todas = (await paginas(FONTE)).sort((a, b) => (a[0] === "/" ? -1 : b[0] === "/" ? 1 : a[0].localeCompare(b[0])));
const rotas = new Map(todas.map(([c]) => [c, nomeDe(c)]));
const ligar = (html) => html
  .replace(/href="\/([^"#]*)(#[^"]*)?"/g, (m, c, h) => h === "#explorador" && rotas.has("/" + c) ? `href="#${rotas.get("/" + c)}" data-fica` : h && c === "produtos/" ? `href="#${rotas.get("/produtos/")}" data-linha-ir="${h.slice(1)}"` : h ? `href="${h}"` : rotas.has("/" + c) ? `href="#${rotas.get("/" + c)}"` : m)
  .replace(/(src|href)="\/assets\//g, '$1="assets/');

let casca = "", vistas = "", titulos = {};
for (const [c, arq] of todas) {
  const html = await readFile(arq, "utf8");
  const nome = rotas.get(c);
  titulos[nome] = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "DULAR";
  const [antes, resto] = html.split('<main id="conteudo">');
  const [miolo, depois] = resto.split("</main>");
  if (c === "/") casca = [antes, depois];
  // Páginas com barra e rodapé próprios (a de distribuidores) trazem esses blocos para dentro da tela.
  const lpAntes = (antes.match(/<!--lp:antes-->([\s\S]*?)<!--\/lp:antes-->/) || [])[1] || "";
  const lpDepois = (depois.match(/<!--lp:depois-->([\s\S]*?)<!--\/lp:depois-->/) || [])[1] || "";
  vistas += `<div data-rota="${nome.replace(/[^a-z0-9-]/g, "")}"${c === "/" ? "" : " hidden"}>${lpAntes}${miolo}${lpDepois}</div>\n`;
}
const roteador = `<script>
(function(){
  var titulos=${JSON.stringify(titulos).replace(/</g, "\\u003c")};
  var primeira=true, ficar=false;
  document.addEventListener("click",function(ev){var a=ev.target.closest?ev.target.closest("a[data-fica]"):null; ficar=!!a;},true);
  var nav={"inicio":"inicio","produtos":"produtos","onde-encontrar":"onde-encontrar","nossa-historia":"nossa-historia","trabalhe-conosco":"trabalhe-conosco","contato":"contato","representante":"representante"};
  function mostrar(){
    var h=(location.hash||"").replace("#","")||"inicio", alvo=null;
    var vista=document.querySelector('[data-rota="'+h+'"]');
    if(!vista){ alvo=document.getElementById(h); vista=alvo&&alvo.closest("[data-rota]"); if(!vista){ if(alvo) return; vista=document.querySelector('[data-rota="inicio"]'); } }
    var trocar=function(){document.querySelectorAll("[data-rota]").forEach(function(v){v.hidden=v!==vista;});document.body.classList.toggle("lp",vista.getAttribute("data-rota")==="seja-distribuidor");document.body.classList.toggle("portal-pg",vista.getAttribute("data-rota")==="representante");var exp=ficar&&vista.querySelector("[data-exp]"); ficar=false; if(alvo) alvo.scrollIntoView(); else if(exp) exp.scrollIntoView({behavior:"instant",block:"start"}); else window.scrollTo({top:0,left:0,behavior:"instant"});};
    if(document.startViewTransition&&primeira===false&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches){ var vt=document.startViewTransition(trocar); if(vt&&vt.ready) vt.ready.catch(function(){}); } else trocar();
    primeira=false;
    var nome=vista.getAttribute("data-rota"), topo=nome.indexOf("produto-")===0?"produtos":nome;
    document.title=titulos[nome]||"DULAR";
    document.querySelectorAll("nav.menu a").forEach(function(a){ if(a.getAttribute("href")==="#"+(nav[topo]||"")) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current"); });
    setTimeout(function(){window.dispatchEvent(new Event("dular:tela"));},60);
  }
  window.addEventListener("hashchange",mostrar); mostrar();
})();
</script>`;
const saida = ligar(casca[0]).replace(/<link rel="canonical"[^>]*>\n?/, "").replace(/<link rel="(icon|apple-touch-icon|manifest)"[^>]*>\n?/g, "").replace(/<meta property="og:[^>]*>\n?/g, "").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/, "")
  .replace("<title>", '<meta name="robots" content="noindex">\n<title>')
  .replace("</title>", `</title>\n<meta name="claude:search" content="${BUSCA_CLAUDE}">`)
  // Na prévia os PDFs não baixam (o visor de artefatos não permite): os botões ficam só como indicação.
  + '<main id="conteudo">\n' + ligar(vistas.replace(/<a class="tag baixar" href="\/assets\/docs\/[^"]*" download data-doc/g, '<a class="tag baixar" data-doc role="link" aria-disabled="true" title="O download fica ativo no site publicado"')) + "</main>"
  + ligar(casca[1]).replace(/(<script type="application\/json" id="dular-cfg">)(.*?)(<\/script>)/s, (m, a, j, b) => `${a}${JSON.stringify({ ...JSON.parse(j), url: undefined, chave: undefined, previa: true, lojas: LOJAS }).replace(/</g, "\\u003c")}${b}`)
    .replace('<div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>\n</footer>', '<p class="wrap" style="font-size:13px;padding-bottom:18px;color:#8D99B5">Prévia para aprovação. Os formulários estão desligados nesta versão.</p>\n<div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>\n</footer>')
    .replace("</body>", roteador + "\n</body>");
await rm("previa", { recursive: true, force: true });
await mkdir("previa", { recursive: true });
await cp(`${FONTE}/assets`, "previa/assets", { recursive: true });
// Os PDFs da biblioteca técnica não entram na prévia: lá os documentos aparecem listados, sem download.
await rm("previa/assets/docs", { recursive: true, force: true });
await rm("previa/assets/vendor/pdfjs", { recursive: true, force: true });
// As imagens de compartilhamento (WhatsApp, Facebook) só fazem sentido no site publicado.
await rm("previa/assets/og", { recursive: true, force: true });
await rm("previa/assets/og.jpg", { force: true });
// A biblioteca do mapa (MapLibre) não vai junto com a prévia: lá ela é carregada do CDN que a página de prévia aceita.
// No site publicado ela é servida pelo próprio site, a partir de assets/vendor/maplibre.
const versaoMapa = ((await readFile("assets/vendor/maplibre/LEIA-ME.txt", "utf8")).match(/MapLibre GL JS (\d+\.\d+\.\d+)/) || [])[1];
if (!versaoMapa) throw new Error("Não achei a versão do MapLibre em assets/vendor/maplibre/LEIA-ME.txt");
const MOTOR = process.env.MOTOR_MAPA || `https://cdn.jsdelivr.net/npm/maplibre-gl@${versaoMapa}/dist/`;
for (const arq of ["maplibre-gl.js", "maplibre-gl-worker.js", "LICENSE.txt"]) await rm(`previa/assets/vendor/maplibre/${arq}`, { force: true });
await writeFile("previa/assets/vendor/maplibre/maplibre-gl.css", `@import url("${MOTOR}maplibre-gl.css");\n`);
await writeFile("previa/assets/vendor/maplibre/carregar.js", `// Prévia: o MapLibre vem do CDN (${MOTOR}); o trabalhador nasce de um endereço blob que importa o arquivo de lá.
import * as ml from "${MOTOR}maplibre-gl.mjs";
ml.setWorkerUrl(URL.createObjectURL(new Blob(['import "${MOTOR}maplibre-gl-worker.mjs";'], { type: "text/javascript" })));
window.DULAR_ML = ml;
window.dispatchEvent(new Event("dular:ml"));
`);
await writeFile("previa/assets/vendor/maplibre/LEIA-ME.txt", `Na prévia, o MapLibre GL JS ${versaoMapa} (BSD-3-Clause) é carregado de ${MOTOR}\nNo site publicado os arquivos ficam em assets/vendor/maplibre, servidos pelo próprio site.\n`);
await writeFile("previa/index.html", saida);
console.log(`Prévia gerada em previa/ com ${todas.length} telas.`);
