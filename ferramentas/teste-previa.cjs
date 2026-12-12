// Teste de fumaça da prévia de aprovação: abre cada tela, no computador e no celular, e confere o essencial.
//
// Uso:  MOTOR_MAPA=http://127.0.0.1:8777/ node previa.mjs && python3 -m http.server 8766 -d previa &
//       node ferramentas/teste-previa.cjs [http://127.0.0.1:8766/]
// Precisa do Playwright (npm i playwright, ou PLAYWRIGHT=/caminho/para/playwright).
// A prévia carrega o motor do mapa de um CDN. Para testar sem internet, sirva a pasta dist/ do pacote maplibre-gl em
// http://127.0.0.1:8777/ (com Access-Control-Allow-Origin: *) e gere a prévia com MOTOR_MAPA apontando para lá.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
(async () => {
  const base = process.argv[2] || "http://127.0.0.1:8766/";
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const r = []; const ok = (n, c, x) => r.push((c ? "ok    " : "FALHA ") + n + (c || x === undefined ? "" : " → " + JSON.stringify(x)));
  for (const [w, h] of [[1366, 820], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700 });
    await ctx.addInitScript(() => { try { localStorage.setItem("dular-cookies", "essenciais"); } catch (e) {} });
    const p = await ctx.newPage(); const erros = [], fora = [], falhas = [];
    p.on("pageerror", (e) => erros.push(e.message.slice(0, 160)));
    p.on("console", (m) => { if (m.type() === "error" && !/net::|Failed to load resource/.test(m.text())) erros.push("console: " + m.text().slice(0, 160)); });
    p.on("request", (q) => { const u = q.url(); if (!u.startsWith(base) && !/^data:|^blob:|^https:\/\/fonts\.(googleapis|gstatic)\.com\/|^https:\/\/cdn\.jsdelivr\.net\/npm\/maplibre-gl@|^http:\/\/127\.0\.0\.1:8777\//.test(u)) fora.push(u.slice(0, 90)); });
    p.on("response", (x) => { if (x.status() >= 400 && x.url().startsWith(base)) falhas.push(x.status() + " " + x.url().slice(base.length)); });
    await p.goto(base, { waitUntil: "load" }); await p.waitForTimeout(900);
    const rotas = await p.evaluate(() => [...document.querySelectorAll("[data-rota]")].map((x) => x.getAttribute("data-rota")).filter((x, i, a) => /^[a-z0-9-]+$/.test(x) && a.indexOf(x) === i));
    ok(`${w}: a prévia traz as telas do site`, rotas.length >= 27, rotas.length);
    const ruins = [];
    for (const rota of rotas) {
      await p.evaluate((x) => { location.hash = "#" + x; }, rota); await p.waitForTimeout(260);
      const s = await p.evaluate((x) => { const v = document.querySelector('[data-rota="' + x + '"]'); const vis = [...document.querySelectorAll("[data-rota]")].filter((e) => !e.hidden && /^[a-z0-9-]+$/.test(e.getAttribute("data-rota"))).map((e) => e.getAttribute("data-rota")); return { visivel: v && !v.hidden, outras: vis.filter((y) => y !== x), h1: v ? v.querySelectorAll("h1").length : 0, alt: v ? Math.round(v.getBoundingClientRect().height) : 0, lateral: document.documentElement.scrollWidth > innerWidth + 1, quebradas: [...(v || document).querySelectorAll("img")].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.getAttribute("src")).slice(0, 3) }; }, rota);
      if (!s.visivel || s.outras.length || s.h1 !== 1 || s.alt < 200 || s.lateral || s.quebradas.length) ruins.push([rota, s]);
    }
    ok(`${w}: cada tela abre sozinha, com um título principal, sem rolagem lateral e sem imagem quebrada`, ruins.length === 0, ruins.slice(0, 4));
    // início: sete blocos, cartão de linha abre o catálogo já na linha
    await p.evaluate(() => { location.hash = "#inicio"; }); await p.waitForTimeout(500);
    const blocos = await p.evaluate(() => [...document.querySelectorAll('[data-rota="inicio"] > section')].filter((s) => !s.hidden).map((s) => s.className.split(" ")[0]));
    ok(`${w}: a página inicial tem os blocos combinados`, ["capa-c", "linhas-c", "destaque-c", "fabrica-c", "b2b-c", "duvidas"].every((x) => blocos.includes(x)) && !blocos.includes("cena-am") && !blocos.includes("ambientes"), blocos);
    await p.click('[data-rota="inicio"] a.lc.t-amarelo'); await p.waitForTimeout(900);
    const linha = await p.evaluate(() => ({ hash: location.hash, ativa: ((document.querySelector('[data-rota="produtos"] [data-exp] [data-linha][aria-pressed=true]') || {}).textContent || "").trim() }));
    ok(`${w}: o cartão da linha Roupas abre o catálogo já em Roupas`, linha.hash === "#produtos" && /Roupas/.test(linha.ativa), linha);
    // rodapé e menu
    const rod = await p.evaluate(() => { const f = document.querySelector("footer.rodape"), a = f && f.querySelector(".rodape-credito a"); return { alt: f ? Math.round(f.getBoundingClientRect().height) : 0, credito: f ? (f.querySelector(".rodape-credito") || {}).textContent : "", link: a && a.href, alvo: a && a.target }; });
    ok(`${w}: o rodapé traz o crédito da Meridian com o link`, /Desenvolvido pela Meridian/.test(rod.credito) && /^https:\/\/www\.meridianstudio\.com\.br\/?$/.test(rod.link) && rod.alvo === "_blank", rod);
    ok(`${w}: sem barra de atalhos embaixo`, await p.evaluate(() => !document.querySelector(".barra-m")));
    // mapa
    await p.evaluate(() => { location.hash = "#onde-encontrar"; });
    const modo = await p.waitForFunction(() => { const x = document.querySelector("[data-loc]"); return x && x.getAttribute("data-mapa"); }, null, { timeout: 45000 }).then((x) => x.jsonValue()).catch(() => "nada");
    ok(`${w}: o mapa abre dentro da prévia`, modo === "base", modo);
    await p.fill("#loc-campo", "Contagem"); await p.press("#loc-campo", "Enter"); await p.waitForTimeout(1500);
    ok(`${w}: a busca do mapa escolhe a cidade`, await p.evaluate(() => (document.querySelector("#loc-detalhe .loc-cidade") || {}).textContent === "Contagem, MG"));
    ok(`${w}: nada é pedido a outros sites`, fora.length === 0, [...new Set(fora)].slice(0, 5));
    ok(`${w}: nenhum arquivo próprio falha`, falhas.length === 0, falhas.slice(0, 5));
    ok(`${w}: nenhum erro de script`, erros.length === 0, erros.slice(0, 5));
    await ctx.close();
  }
  await b.close();
  const f = r.filter((x) => x.startsWith("FALHA")); console.log(r.join("\n")); console.log(`\n${r.length - f.length} de ${r.length} conferências passaram.`); process.exit(f.length ? 1 : 0);
})();
