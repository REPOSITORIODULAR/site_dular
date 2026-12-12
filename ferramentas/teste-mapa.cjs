// Teste do localizador de pontos de venda (página "Onde encontrar"), no navegador de verdade.
//
// Uso:  node build.mjs && python3 -m http.server 8765 -d dist &
//       node ferramentas/teste-mapa.cjs [http://127.0.0.1:8765] [--ruas]
// Precisa do Playwright (npm i playwright, ou PLAYWRIGHT=/caminho/para/playwright).
//
// Por padrão o teste não depende da internet: o serviço do mapa de ruas e os serviços de CEP ficam bloqueados, e o que
// se confere é o mapa de base que vai junto com o site e a tabela de CEP embutida. Com --ruas, confere também o mapa
// de ruas ao vivo (OpenFreeMap), como um visitante comum.
// Os endereços usados na parte "loja com endereço" são inventados e existem só dentro deste teste.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const args = process.argv.slice(2), SITE = (args.find((a) => /^https?:/.test(a)) || "http://127.0.0.1:8765").replace(/\/$/, ""), RUAS = args.includes("--ruas");
const URL_PAG = SITE + "/onde-encontrar/";
const r = [], avisos = [];
const ok = (nome, cond, extra) => { r.push((cond ? "ok    " : "FALHA ") + nome + (cond || extra === undefined ? "" : " → " + JSON.stringify(extra))); return !!cond; };
const INVENTADAS = [
  ["Loja de Teste A", 0, ["Rua de Teste, 100", "Bairro Teste", "32010-000", "(31) 3333-4444", -44.0539, -19.9321]],
  ["Loja de Teste B", 0, ["Avenida Exemplo, 2500", "Bairro Exemplo", "32040-000", "", -44.0812, -19.9105]],
  ["Loja de Teste C", 0, ["Praça Fictícia, 7", "Centro", "32015-100", "", null, null]],
];

(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  async function abrir(op) {
    op = op || {};
    const ctx = await b.newContext({ viewport: op.celular ? { width: 390, height: 844 } : { width: 1366, height: 860 }, hasTouch: !!op.celular, isMobile: !!op.celular, deviceScaleFactor: 1 });
    await ctx.addInitScript(() => { try { localStorage.setItem("dular-cookies", "essenciais"); } catch (e) {} });
    if (!op.ruas) await ctx.route(/tiles\.openfreemap\.org/, (x) => x.abort());
    await ctx.route(/cep\.awesomeapi\.com\.br|viacep\.com\.br/, (x) => x.abort());
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (x) => x.abort());
    if (op.enderecos) await ctx.route(/\/assets\/lojas\.json/, async (rota) => {
      const resp = await rota.fetch(), d = await resp.json();
      const c = d.c.find((x) => x[0] === "Contagem"); c[5] = INVENTADAS.concat(c[5]); c[4] += INVENTADAS.length;
      await rota.fulfill({ response: resp, json: d });
    });
    const p = await ctx.newPage(), erros = [];
    p.on("console", (m) => { const t = m.text(); if (m.type() === "error" && !/ERR_FAILED|ERR_BLOCKED|Failed to load resource|net::/.test(t)) erros.push(t.slice(0, 200)); });
    p.on("pageerror", (e) => erros.push("erro de script: " + e.message.slice(0, 200)));
    await p.goto(URL_PAG, { waitUntil: "load" });
    return { ctx, p, erros };
  }
  const mapaPronto = async (p) => { try { await p.waitForFunction(() => { const x = document.querySelector("[data-loc]"); return x && x.getAttribute("data-mapa"); }, null, { timeout: 60000 }); } catch (e) {} await p.waitForTimeout(1200); return p.evaluate(() => document.querySelector("[data-loc]").getAttribute("data-mapa")); };
  const parado = async (p) => { await p.waitForFunction(() => { const m = document.querySelector("[data-loc]").mapa; return m && !m.isMoving() && !m.isZooming(); }, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(350); };
  const zoom = (p) => p.evaluate(() => +document.querySelector("[data-loc]").mapa.getZoom().toFixed(3));
  const centro = (p) => p.evaluate(() => { const c = document.querySelector("[data-loc]").mapa.getCenter(); return [+c.lng.toFixed(4), +c.lat.toFixed(4)]; });
  const caixa = (p) => p.locator("#loc-mapa").boundingBox();
  const buscar = async (p, texto) => { await p.fill("#loc-campo", texto); await p.press("#loc-campo", "Enter"); await p.waitForTimeout(700); };
  const titulo = (p) => p.evaluate(() => { const h = document.querySelector("#loc-detalhe .loc-cidade"); return h && !document.querySelector("#loc-detalhe").hidden ? h.textContent : ""; });
  const balao = (p) => p.evaluate(() => { const x = document.querySelector(".maplibregl-popup-content"); return x ? x.innerText.replace(/\s+/g, " ").trim() : ""; });

  // ===== 1. Computador, mapa de base (sem internet) =====
  {
    const { ctx, p, erros } = await abrir();
    const total = await p.evaluate(() => document.querySelectorAll("#loc-lista button[data-id]").length);
    const dados = await p.evaluate(() => fetch("/assets/lojas.json").then((x) => x.json()));
    ok("a lista traz todas as cidades do arquivo de dados", total === dados.cidades && total > 100, { total, cidades: dados.cidades });
    ok("o título da página é um h1 único", await p.evaluate(() => document.querySelectorAll("h1").length === 1));
    const modo = await mapaPronto(p);
    ok("sem o serviço de ruas, o mapa de base abre no lugar", modo === "base", modo);
    const tam = await caixa(p);
    ok("o mapa ocupa uma área útil na tela", tam && tam.width > 500 && tam.height > 400, tam);
    ok("os créditos do mapa de base aparecem", /Natural Earth/.test(await p.evaluate(() => (document.querySelector(".maplibregl-ctrl-attrib") || {}).textContent || "")));
    ok("o mapa não gira nem inclina", await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa; return !m.dragRotate.isEnabled() && m.getMaxPitch() === 0; }));

    // busca por nome
    await p.fill("#loc-campo", "contag"); await p.waitForTimeout(300);
    const visiveis = await p.evaluate(() => [...document.querySelectorAll("#loc-lista li")].filter((li) => !li.hidden).map((li) => li.textContent.trim().slice(0, 30)));
    ok("digitar filtra a lista de cidades", visiveis.length === 1 && /Contagem/.test(visiveis[0]), visiveis.slice(0, 4));
    await p.press("#loc-campo", "Enter"); await p.waitForTimeout(600); await parado(p);
    ok("Enter escolhe a cidade", (await titulo(p)) === "Contagem, MG", await titulo(p));
    const lojas = await p.evaluate(() => [...document.querySelectorAll("#loc-detalhe .loc-lojas a")].slice(0, 30).map((a) => ({ h: a.href, t: a.target, rel: a.rel, n: a.textContent.trim().slice(0, 40) })));
    ok("a cidade mostra as lojas, cada uma com link para o endereço em nova aba", lojas.length >= 10 && lojas.every((l) => l.h.startsWith("https://www.google.com/maps/search/?api=1&query=") && l.t === "_blank" && /noopener/.test(l.rel)), lojas.slice(0, 2));
    ok("o balão da cidade abre no mapa", /Contagem, MG .*pontos de venda/.test(await balao(p)), await balao(p));
    const c1 = await centro(p);
    ok("o mapa vai até a cidade escolhida", Math.abs(c1[0] + 44.05) < 0.25 && Math.abs(c1[1] + 19.93) < 0.25, c1);
    ok("a cidade escolhida fica marcada na lista para leitores de tela", await p.evaluate(() => !!document.querySelector('#loc-lista button[aria-current="true"]')));
    await p.click("#loc-detalhe .loc-voltar"); await p.waitForTimeout(400);
    ok("“Todas as cidades” volta para a lista e fecha o balão", (await titulo(p)) === "" && (await balao(p)) === "" && await p.evaluate(() => !document.querySelector("#loc-lista").hidden));

    // CEP (tabela embutida, porque os serviços estão bloqueados)
    await buscar(p, "32010-000"); await p.waitForTimeout(4600); await parado(p);
    ok("CEP de Contagem leva a Contagem", (await titulo(p)) === "Contagem, MG" && /CEP 32010-000/.test(await p.evaluate(() => document.querySelector("#loc-detalhe").innerText)), await titulo(p));
    await buscar(p, "01310-100"); await p.waitForTimeout(4600);
    ok("CEP de outro estado explica a área de atendimento", /Minas Gerais e o Espírito Santo/.test(await titulo(p)), await titulo(p));
    await buscar(p, "32010-00"); await p.waitForTimeout(300);
    ok("CEP incompleto pede os 8 números", /8 números/.test(await p.evaluate(() => document.querySelector("#loc-resumo").textContent)));
    await buscar(p, "Xyzabcde"); await p.waitForTimeout(900);
    ok("nome que não existe avisa com clareza", /Não encontramos/.test(await titulo(p)), await titulo(p));
    // cidade de MG sem ponto de venda: mostra as mais próximas
    const semLoja = await p.evaluate(async () => { const [s, d] = await Promise.all([fetch("/assets/mapa/sedes.json").then((x) => x.json()), fetch("/assets/lojas.json").then((x) => x.json())]); const com = new Set(d.c.map((c) => c[6])); const nomes = {}; s.forEach((x) => { nomes[x[0]] = (nomes[x[0]] || 0) + 1; }); return s.find((x) => !com.has(x[4]) && x[1] === "MG" && nomes[x[0]] === 1 && !d.c.some((c) => c[0].toLowerCase().startsWith(x[0].toLowerCase())))[0]; });
    await buscar(p, semLoja); await p.waitForTimeout(1200); await parado(p);
    const perto = await p.evaluate(() => [...document.querySelectorAll("#loc-detalhe .loc-perto button")].map((x) => x.textContent.trim().slice(0, 50)));
    ok("cidade sem ponto de venda mostra as mais próximas", (await titulo(p)).startsWith("Perto de " + semLoja) && perto.length >= 3 && perto.length <= 5, { semLoja, t: await titulo(p), perto });
    await p.click("#loc-detalhe .loc-perto button"); await p.waitForTimeout(600); await parado(p);
    ok("escolher uma cidade próxima abre essa cidade", /, (MG|ES)$/.test(await titulo(p)) && !(await titulo(p)).startsWith("Perto"), await titulo(p));

    // zoom com a roda, arrastar, botões (com o balão fechado, para o mouse ficar em cima do mapa)
    await p.click("#loc-detalhe .loc-voltar"); await p.waitForTimeout(300);
    await p.click('[data-zoom="casa"]'); await parado(p);
    const q = await caixa(p), cx = q.x + q.width / 2, cy = q.y + q.height / 2;
    await p.mouse.move(cx, cy);
    const z0 = await zoom(p);
    for (let k = 0; k < 4; k++) { await p.mouse.wheel(0, -320); await p.waitForTimeout(140); } await parado(p);
    const z1 = await zoom(p);
    ok("a roda do mouse aproxima o mapa", z1 > z0 + 0.5, { z0, z1 });
    for (let k = 0; k < 2; k++) { await p.mouse.wheel(0, 320); await p.waitForTimeout(140); } await parado(p);
    const z2 = await zoom(p);
    ok("a roda do mouse afasta o mapa", z2 < z1 - 0.2, { z1, z2 });
    const a0 = await centro(p);
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx - 180, cy + 90, { steps: 10 }); await p.mouse.up(); await parado(p);
    const a1 = await centro(p);
    ok("clicar e arrastar move o mapa", Math.abs(a1[0] - a0[0]) > 0.05 && Math.abs(a1[1] - a0[1]) > 0.02, { a0, a1 });
    await p.click('[data-zoom="+"]'); await parado(p); const z3 = await zoom(p);
    await p.click('[data-zoom="-"]'); await parado(p); const z4 = await zoom(p);
    ok("os botões + e − mudam o zoom", z3 > z2 + 0.5 && z4 < z3 - 0.5, { z2, z3, z4 });
    const botoes = await p.evaluate(() => [...document.querySelectorAll("[data-zoom]")].map((x) => [x.getAttribute("data-zoom"), x.getAttribute("aria-label") || x.textContent.trim()]));
    ok("os botões do mapa têm nome para leitores de tela", botoes.length === 3 && botoes.every((x) => x[1] && x[1].length > 3), botoes);
    await p.click('[data-zoom="casa"]'); await parado(p);
    const z5 = await zoom(p);
    ok("o botão de ver tudo volta para Minas e Espírito Santo", z5 < 6.6 && z5 > 3.5, z5);

    // grupos e pinos
    const grupo = await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa; const f = m.queryRenderedFeatures({ layers: ["grupos"] }).sort((x, y) => y.properties.point_count - x.properties.point_count)[0]; if (!f) return null; const pt = m.project(f.geometry.coordinates); return { x: pt.x, y: pt.y, n: f.properties.point_count, soma: f.properties.soma }; });
    ok("as cidades aparecem agrupadas quando o mapa está afastado", !!grupo && grupo.n > 1 && grupo.soma > grupo.n, grupo);
    if (grupo) {
      const zAntes = await zoom(p); await p.mouse.click(q.x + grupo.x, q.y + grupo.y); await p.waitForTimeout(500); await parado(p);
      ok("clicar num grupo aproxima o mapa", (await zoom(p)) > zAntes + 0.4, { zAntes, depois: await zoom(p) });
    }
    await p.evaluate(() => document.querySelector("[data-loc]").mapa.jumpTo({ center: [-43.86, -16.72], zoom: 8.4 })); await p.waitForTimeout(900); await parado(p);
    const pino = await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa, t = m.getCanvas().getBoundingClientRect(); const fs = m.queryRenderedFeatures({ layers: ["pinos"] }).map((f) => ({ f, pt: m.project(f.geometry.coordinates) })).filter((x) => x.pt.x > 60 && x.pt.y > 60 && x.pt.x < t.width - 60 && x.pt.y < t.height - 60); const x = fs.sort((u, v) => v.f.properties.l - u.f.properties.l)[0]; return x ? { x: x.pt.x, y: x.pt.y, nome: x.f.properties.n } : null; });
    ok("de perto, cada cidade tem o seu pino", !!pino, pino);
    if (pino) {
      await p.mouse.click(q.x + pino.x, q.y + pino.y); await p.waitForTimeout(700); await parado(p);
      ok("clicar no pino abre a cidade no painel e o balão no mapa", (await titulo(p)).startsWith(pino.nome + ",") && (await balao(p)).startsWith(pino.nome + ","), { pino: pino.nome, titulo: await titulo(p), balao: (await balao(p)).slice(0, 60) });
      await p.click(".maplibregl-popup-content .btn"); await p.waitForTimeout(400);
      ok("“Ver as lojas” leva o foco para a lista de lojas da cidade", await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("loc-cidade")));
    }
    // teclado
    await p.click("#loc-detalhe .loc-voltar"); await p.waitForTimeout(300);
    await p.fill("#loc-campo", ""); await p.focus("#loc-lista li:nth-child(3) button"); await p.keyboard.press("Enter"); await p.waitForTimeout(600); await parado(p);
    ok("a lista funciona pelo teclado e o foco vai para o nome da cidade", (await titulo(p)).length > 3 && await p.evaluate(() => document.activeElement.classList.contains("loc-cidade")), await titulo(p));
    ok("sem rolagem lateral no computador", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    ok("nenhum erro de script no computador", erros.length === 0, erros.slice(0, 4));
    await ctx.close();
  }

  // ===== 2. Loja com endereço e posição (dados inventados, só neste teste) =====
  {
    const { ctx, p, erros } = await abrir({ enderecos: true });
    await mapaPronto(p);
    await buscar(p, "Contagem"); await parado(p);
    const linhas = await p.evaluate(() => [...document.querySelectorAll("#loc-detalhe .loc-lojas li")].slice(0, 4).map((li) => { const x = li.firstElementChild; return { tag: x.tagName, nome: (x.querySelector("b") || {}).textContent, end: (x.querySelector("small") || {}).textContent || "", href: x.href || "" }; }));
    ok("loja com endereço mostra o endereço na lista", linhas[0].nome === "Loja de Teste A" && linhas[0].end === "Rua de Teste, 100, Bairro Teste", linhas[0]);
    ok("loja com posição abre no próprio mapa (botão); sem posição, vai para o Google Maps com o endereço", linhas[0].tag === "BUTTON" && linhas[1].tag === "BUTTON" && linhas[2].tag === "A" && /Pra%C3%A7a%20Fict%C3%ADcia/.test(linhas[2].href) && linhas[3].tag === "A", linhas);
    await p.click("#loc-detalhe .loc-lojas li:first-child button"); await p.waitForTimeout(800); await parado(p);
    const b1 = await balao(p);
    ok("o balão da loja mostra nome, endereço, cidade, CEP e telefone", /Loja de Teste A/.test(b1) && /Rua de Teste, 100, Bairro Teste/.test(b1) && /Contagem, MG, CEP 32010-000/.test(b1) && /\(31\) 3333-4444/.test(b1) && /Como chegar/.test(b1), b1);
    const rota = await p.evaluate(() => { const a = document.querySelector(".maplibregl-popup-content a.btn"), f = document.querySelector(".maplibregl-popup-content .loc-pop-fone"); return { h: a.href, t: a.target, rel: a.rel, fone: f && f.getAttribute("href") }; });
    ok("“Como chegar” abre a rota em nova aba e o telefone é clicável", rota.h.startsWith("https://www.google.com/maps/dir/?api=1&destination=") && /Rua%20de%20Teste/.test(rota.h) && rota.t === "_blank" && /noopener/.test(rota.rel) && rota.fone === "tel:+553133334444", rota);
    const c2 = await centro(p);
    ok("o mapa vai até a loja", Math.abs(c2[0] + 44.0539) < 0.02 && Math.abs(c2[1] + 19.9321) < 0.02, c2);
    await p.click(".maplibregl-popup-close-button"); await p.waitForTimeout(300);
    const pl = await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa; const f = m.queryRenderedFeatures({ layers: ["lojas-p"] }).find((x) => x.properties.n === "Loja de Teste B") || m.querySelectorAll; if (!f || !f.geometry) { m.jumpTo({ center: [-44.0812, -19.9105], zoom: 10.4 }); return null; } const pt = m.project(f.geometry.coordinates); return { x: pt.x, y: pt.y }; });
    await p.waitForTimeout(900); await parado(p);
    const pl2 = pl || await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa; const f = m.queryRenderedFeatures({ layers: ["lojas-p"] }).find((x) => x.properties.n === "Loja de Teste B"); if (!f) return null; const pt = m.project(f.geometry.coordinates); return { x: pt.x, y: pt.y }; });
    ok("cada loja com posição tem o seu pino no mapa", !!pl2, pl2);
    if (pl2) {
      const q = await caixa(p); await p.mouse.click(q.x + pl2.x, q.y + pl2.y); await p.waitForTimeout(700);
      const b2 = await balao(p);
      ok("clicar no pino da loja mostra o endereço dela", /Loja de Teste B/.test(b2) && /Avenida Exemplo, 2500, Bairro Exemplo/.test(b2), b2);
    }
    ok("nenhum erro de script com lojas com endereço", erros.length === 0, erros.slice(0, 4));
    await ctx.close();
  }

  // ===== 3. Celular =====
  {
    const { ctx, p, erros } = await abrir({ celular: true });
    const modo = await mapaPronto(p);
    ok("no celular o mapa também abre", modo === "base", modo);
    const tam = await caixa(p);
    ok("no celular o mapa tem altura para usar com o dedo", tam && tam.height >= 320 && tam.width >= 320, tam);
    ok("no celular não existe barra fixa de atalhos embaixo", await p.evaluate(() => !document.querySelector(".barra-m")));
    await p.fill("#loc-campo", "Montes Claros"); await p.press("#loc-campo", "Enter"); await p.waitForTimeout(1500); await parado(p);
    ok("no celular a busca escolhe a cidade", (await titulo(p)) === "Montes Claros, MG", await titulo(p));
    const topoMapa = await p.evaluate(() => Math.round(document.querySelector(".loc-mapa").getBoundingClientRect().top));
    ok("no celular a tela rola até o mapa depois da escolha", topoMapa > -40 && topoMapa < 260, topoMapa);
    ok("no celular os alvos de toque da lista têm pelo menos 44px", await p.evaluate(() => [...document.querySelectorAll("#loc-detalhe .loc-lojas a")].slice(0, 12).every((a) => a.getBoundingClientRect().height >= 44)));
    ok("sem rolagem lateral no celular", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    ok("nenhum erro de script no celular", erros.length === 0, erros.slice(0, 4));
    await ctx.close();
  }

  // ===== 4. Mapa de ruas ao vivo (opcional) =====
  if (RUAS) {
    const { ctx, p, erros } = await abrir({ ruas: true });
    const modo = await mapaPronto(p);
    if (ok("com internet, o mapa de ruas abre", modo === "ruas", modo)) {
      ok("os créditos do OpenStreetMap aparecem", /OpenStreetMap/.test(await p.evaluate(() => (document.querySelector(".maplibregl-ctrl-attrib") || {}).textContent || "")));
      await buscar(p, "Betim"); await p.waitForTimeout(1500); await parado(p);
      ok("no mapa de ruas a cidade abre de perto", (await zoom(p)) >= 10.5, await zoom(p));
      await p.evaluate(() => document.querySelector("[data-loc]").mapa.jumpTo({ center: [-44.198, -19.968], zoom: 15.5 }));
      await p.waitForFunction(() => document.querySelector("[data-loc]").mapa.areTilesLoaded(), null, { timeout: 30000 }).catch(() => avisos.push("as peças do mapa de ruas demoraram a chegar"));
      const ruas = await p.evaluate(() => { const m = document.querySelector("[data-loc]").mapa; return m.queryRenderedFeatures().filter((f) => f.sourceLayer === "transportation" || f.sourceLayer === "transportation_name").length; });
      ok("de perto aparecem as ruas", ruas > 20, ruas);
    }
    ok("nenhum erro de script no mapa de ruas", erros.length === 0, erros.slice(0, 4));
    await ctx.close();
  }

  await b.close();
  const falhas = r.filter((x) => x.startsWith("FALHA"));
  console.log(r.join("\n")); if (avisos.length) console.log("avisos: " + avisos.join("; "));
  console.log(`\n${r.length - falhas.length} de ${r.length} conferências passaram.`);
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => { console.error("o teste parou:", e); process.exit(2); });
