// O que acontece quando o motor do mapa não chega ou não termina de abrir: a lista de cidades tem de continuar funcionando.
// Uso: node ferramentas/teste-mapa-falha.cjs [url da prévia]   (a prévia precisa ter sido gerada com MOTOR_MAPA=http://127.0.0.1:8777/; ver teste-previa.cjs)
// Precisa do Playwright (npm i playwright, ou PLAYWRIGHT=/caminho/para/playwright).
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
(async () => {
  const base = process.argv[2] || "http://127.0.0.1:8766/";
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const r = []; const ok = (n, c, x) => r.push((c ? "ok    " : "FALHA ") + n + (c || x === undefined ? "" : " → " + JSON.stringify(x)));
  const casos = [
    ["motor inteiro barrado", /maplibre-gl\.mjs/, 2500],
    ["só o trabalhador do mapa barrado", /maplibre-gl-worker\.mjs/, 7000],
    ["nada barrado (controle)", null, 5000]
  ];
  for (const [nome, barrar, esperar] of casos) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 820 } });
    await ctx.addInitScript(() => {
      try { localStorage.setItem("dular-cookies", "essenciais"); } catch (e) {}
      new MutationObserver(() => { const e = document.querySelector("[data-loc]"); if (e && !e.hasAttribute("data-espera-mapa")) e.setAttribute("data-espera-mapa", "3500"); }).observe(document, { childList: true, subtree: true });
    });
    const p = await ctx.newPage(); const erros = [];
    p.on("pageerror", (e) => erros.push(e.message.slice(0, 160)));
    if (barrar) await p.route(barrar, (q) => q.abort());
    await p.goto(base + "#onde-encontrar", { waitUntil: "load" });
    await p.waitForTimeout(esperar);
    const s = await p.evaluate(() => { const raiz = document.querySelector("[data-loc]"); const st = raiz.querySelector(".loc-estado, [data-estado]"); return { mapa: raiz.getAttribute("data-mapa"), aviso: (raiz.innerText.match(/Não foi possível abrir o mapa[^\n]*/) || [""])[0], carregando: /Carregando o mapa/.test(raiz.innerText), tela: !!raiz.querySelector("canvas") }; });
    if (barrar) {
      ok(`${nome}: o localizador assume que está sem mapa`, s.mapa === "sem", s);
      ok(`${nome}: aparece o aviso e some o "carregando"`, /lista de cidades funciona/.test(s.aviso) && !s.carregando, s);
    } else ok(`${nome}: o mapa abre normalmente`, s.mapa === "base" && s.tela && !s.aviso, s);
    // a busca por cidade continua funcionando
    const campo = p.locator('[data-loc] input[type="search"], [data-loc] input[type="text"]').first();
    await campo.fill("Contagem"); await campo.press("Enter"); await p.waitForTimeout(900);
    const d = await p.evaluate(() => { const raiz = document.querySelector("[data-loc]"); return { texto: raiz.innerText.replace(/\s+/g, " ").slice(0, 4000) }; });
    ok(`${nome}: a busca por Contagem mostra a cidade e as lojas`, /Contagem/.test(d.texto) && /pontos? de venda|lojas?/i.test(d.texto), d.texto.slice(0, 200));
    ok(`${nome}: sem erro de script`, erros.length === 0, erros);
    await ctx.close();
  }
  await b.close();
  console.log(r.join("\n")); const f = r.filter((x) => x.startsWith("FALHA")).length;
  console.log(`\n${r.length - f} de ${r.length} conferências passaram.`); process.exit(f ? 1 : 0);
})();
