// Gera a imagem de compartilhamento (1200×630) de cada página de produto: assets/og/<slug>.jpg.
// É a imagem que aparece quando o link do produto é enviado no WhatsApp, no Facebook ou no LinkedIn.
// Segue o desenho da imagem geral do site (assets/og.jpg): logo, sol amarelo, arco branco e a faixa das três cores.
//
// Uso:  node ferramentas/og.cjs [slug ...]      (sem slug, gera a de todos os produtos que têm foto)
// Precisa do Playwright (npm i playwright, ou PLAYWRIGHT=/caminho/para/playwright).
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const fs = require("fs"), path = require("path"), http = require("http");
const RAIZ = path.resolve(__dirname, "..");
const ler = (arq) => JSON.parse(fs.readFileSync(path.join(RAIZ, arq), "utf8"));
const produtos = ler("data/produtos.json"), FOTOS = ler("data/fotos.json"), VARIANTES = ler("data/variantes.json");
const e = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lista = (itens) => (itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}` : itens.join(""));
const TIPOS = { ".svg": "image/svg+xml", ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2", ".css": "text/css" };

// Até três fotos: a principal no centro e duas versões nas laterais.
function fotosDe(p) {
  const principal = FOTOS[p.slug] ? p.slug : ((VARIANTES[p.slug] || [])[0] || {}).f;
  // das versões, saem as que são o mesmo arquivo da principal (há produtos em que a foto principal é a de um dos tamanhos)
  const marca = (f) => require("crypto").createHash("sha1").update(fs.readFileSync(path.join(RAIZ, "assets", "img", f + ".webp"))).digest("hex");
  const vistas = new Set(principal ? [marca(principal)] : []);
  const outras = (VARIANTES[p.slug] || []).map((v) => v.f).filter((f) => f && f !== principal && FOTOS[f] && !vistas.has(marca(f)) && vistas.add(marca(f)));
  return principal ? [principal, ...outras.slice(0, 2)] : [];
}
function pagina(p, base) {
  const fotos = fotosDe(p), alturas = fotos.length === 1 ? [470] : fotos.length === 2 ? [450, 380] : [450, 380, 380];
  const ordem = fotos.length === 3 ? [1, 0, 2] : fotos.length === 2 ? [1, 0] : [0];   // a principal no centro (ou à direita, quando são duas)
  const imgs = ordem.map((k) => `<img src="assets/img/${fotos[k]}.webp" style="height:${alturas[k]}px;max-width:${fotos.length === 1 ? 520 : fotos.length === 2 ? 300 : 215}px;object-fit:contain;object-position:bottom;margin:0 -6px;position:relative;z-index:${k === 0 ? 2 : 1}">`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><base href="${base}">
<style>
@font-face{font-family:Poppins;font-weight:400;src:url(assets/fontes/poppins-400.woff) format("woff")}
@font-face{font-family:Poppins;font-weight:500;src:url(assets/fontes/poppins-500.woff) format("woff")}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;background:#FAF8F4;font-family:Poppins,sans-serif;color:#0A3FA8}
.sol{position:absolute;left:520px;top:-152px;width:560px;height:560px;border-radius:50%;background:#FFCC29}
.aro{position:absolute;left:420px;top:-252px;width:760px;height:760px;border-radius:50%;border:2px solid #FFCC29;opacity:.75}
.arco{position:absolute;left:490px;top:192px;width:620px;height:460px;border-radius:310px 310px 0 0;background:#fff}
.fotos{position:absolute;left:490px;width:620px;bottom:34px;display:flex;align-items:flex-end;justify-content:center;filter:drop-shadow(0 14px 18px rgba(7,44,120,.16))}
.logo{position:absolute;left:78px;top:84px;width:300px;height:auto}
.txt{position:absolute;left:80px;top:318px;width:410px}
h1{font-weight:500;font-size:50px;line-height:1.12;letter-spacing:-.02em}
p{margin-top:16px;font-size:25px;line-height:1.3;color:#55607A}
.faixa{position:absolute;left:0;right:0;bottom:0;height:18px;background:linear-gradient(#0A3FA8 0 6px,#E73337 6px 12px,#FFCC29 12px 18px)}
</style></head><body>
<div class="aro"></div><div class="sol"></div><div class="arco"></div>
<div class="fotos">${imgs}</div>
<img class="logo" src="assets/logo.svg" alt="">
<div class="txt"><h1>${e(p.nome)}</h1>${p.emb.length ? `<p>${e(lista(p.emb))}</p>` : ""}</div>
<div class="faixa"></div>
</body></html>`;
}

(async () => {
  const servidor = http.createServer((req, res) => {
    const arq = path.join(RAIZ, path.normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""));
    if (!arq.startsWith(path.join(RAIZ, "assets") + path.sep) || !fs.existsSync(arq)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream" }); fs.createReadStream(arq).pipe(res);
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${servidor.address().port}/`;
  const pedidos = process.argv.slice(2), alvo = produtos.filter((p) => (!pedidos.length || pedidos.includes(p.slug)) && fotosDe(p).length);
  fs.mkdirSync(path.join(RAIZ, "assets", "og"), { recursive: true });
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const p of alvo) {
    await pg.setContent(pagina(p, base), { waitUntil: "load" });
    // o nome encolhe até caber em três linhas, e as fontes e as fotos precisam estar prontas antes da foto
    await pg.evaluate(async () => {
      await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      const h = document.querySelector("h1"); let t = 50;
      while (h.getBoundingClientRect().height > 172 && t > 30) { t -= 2; h.style.fontSize = t + "px"; }
    });
    const destino = path.join(RAIZ, "assets", "og", p.slug + ".jpg");
    await pg.screenshot({ path: destino, type: "jpeg", quality: 85 });
    console.log(p.slug + ".jpg", Math.round(fs.statSync(destino).size / 1024) + " KB");
  }
  await b.close(); servidor.close();
})();
