// Teste da medição (GA4, Google Ads, pixel da Meta) no build com IDs de teste, servido com o _headers de produção (8770).
// Os scripts do Google e da Meta são trocados por arquivos falsos: o teste confere o que o site pede e o que põe nas filas.
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8770";
let falhas = 0, total = 0;
const ok = (c, m, x) => { total++; if (!c) { falhas++; console.log("FALHA", m, x === undefined ? "" : JSON.stringify(x).slice(0, 300)); } else console.log("ok   ", m); };

async function contexto(b, w, escolha) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 700, hasTouch: w < 700 });
  if (escolha) await c.addInitScript((v) => { try { localStorage.setItem("dular-cookies", v); } catch (e) {} }, escolha);
  const pedidos = [], csp = [], erros = [];
  await c.route(/^https:\/\/(www\.googletagmanager\.com|connect\.facebook\.net)\//, (r) => {
    pedidos.push(r.request().url());
    r.fulfill({ status: 200, contentType: "text/javascript", body: "window.__falso=(window.__falso||0)+1;" });
  });
  await c.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, (r) => { pedidos.push(r.request().url()); r.fulfill({ status: 200, contentType: "text/html", body: "<p>zap</p>" }); });
  // O Supabase falso só atende o portal: o envio anônimo do formulário é respondido aqui, como o banco real responde.
  await c.route(/127\.0\.0\.1:8799\/rest\/v1\/(parceiros_leads|contatos)$/, (r) => r.request().method() === "POST" ? r.fulfill({ status: 201, headers: { "Access-Control-Allow-Origin": "*" }, body: "" }) : r.continue());
  const p = await c.newPage();
  p.on("console", (m) => { const t = m.text(); if (/Content Security Policy|Refused to/.test(t)) csp.push(t); else if (m.type() === "error" && !/favicon|tiles\.openfreemap/.test(t)) erros.push(t); });
  p.on("pageerror", (e) => erros.push(e.message));
  return { c, p, pedidos, csp, erros };
}

const filas = (p) => p.evaluate(() => ({
  dl: (window.dataLayer || []).map((a) => Array.from(a)).map((a) => [a[0], typeof a[1] === "string" ? a[1] : "", a[2] && (a[2].send_to || a[2].lead_source || a[2].pagina || "")]),
  fb: window.fbq && window.fbq.queue ? window.fbq.queue.map((a) => Array.from(a).slice(0, 2)) : null,
}));

(async () => {
  const b = await chromium.launch();
  for (const w of [1440, 390]) {
    // 1. Sem escolha: nada de fora carrega, o aviso aparece.
    let t = await contexto(b, w);
    await t.p.goto(BASE + "/"); await t.p.waitForTimeout(800);
    ok(!(await t.p.locator("#cookies").isHidden()), `${w} aviso de cookies aparece`);
    ok(t.pedidos.length === 0, `${w} sem escolha, nada do Google ou da Meta é pedido`, t.pedidos);
    ok(await t.p.evaluate(() => !window.fbq && !window.gtag), `${w} sem escolha, gtag e fbq não existem`);
    // 2. "Só os essenciais": continua sem nada, inclusive na página seguinte.
    await t.p.click('#cookies [data-cookie="essenciais"]'); await t.p.waitForTimeout(500);
    await t.p.goto(BASE + "/produtos/amaciante-de-roupas/"); await t.p.waitForTimeout(800);
    ok(t.pedidos.length === 0, `${w} só os essenciais, nada carrega`, t.pedidos);
    await t.c.close();

    // 3. "Aceitar todos": carrega na hora, sem recarregar a página.
    t = await contexto(b, w);
    await t.p.goto(BASE + "/"); await t.p.waitForTimeout(800);
    await t.p.click('#cookies [data-cookie="todos"]'); await t.p.waitForTimeout(800);
    ok(t.pedidos.some((u) => u.startsWith("https://www.googletagmanager.com/gtag/js?id=G-TESTE12345")), `${w} aceitar todos carrega o gtag`, t.pedidos);
    ok(t.pedidos.some((u) => u.startsWith("https://connect.facebook.net/")), `${w} aceitar todos carrega o pixel`, t.pedidos);
    let f = await filas(t.p);
    ok(f.dl.some((a) => a[0] === "config" && a[1] === "G-TESTE12345") && f.dl.some((a) => a[0] === "config" && a[1] === "AW-1234567890"), `${w} GA4 e Google Ads configurados`, f.dl);
    ok(f.dl.some((a) => a[0] === "consent" && a[1] === "default"), `${w} consentimento registrado`, f.dl);
    ok(f.fb && f.fb.some((a) => a[0] === "init" && a[1] === "123456789012345") && f.fb.some((a) => a[0] === "track" && a[1] === "PageView"), `${w} pixel com init e PageView`, f.fb);

    // 4. Página de produto: view_item e ViewContent.
    await t.p.goto(BASE + "/produtos/amaciante-de-roupas/"); await t.p.waitForTimeout(900);
    f = await filas(t.p);
    ok(f.dl.some((a) => a[0] === "event" && a[1] === "view_item"), `${w} produto: view_item no GA4`, f.dl);
    ok(f.fb && f.fb.some((a) => a[0] === "track" && a[1] === "ViewContent"), `${w} produto: ViewContent no pixel`, f.fb);

    // 5. Clique no WhatsApp: evento, conversão do Ads e Contact.
    const zap = t.p.locator("a.zap");
    if (await zap.isVisible()) {
      await t.p.evaluate(() => document.querySelectorAll("a[href^='https://wa.me']").forEach((a) => a.addEventListener("click", (e) => e.preventDefault())));
      await zap.click(); await t.p.waitForTimeout(300);
      f = await filas(t.p);
      ok(f.dl.some((a) => a[0] === "event" && a[1] === "clique_whatsapp"), `${w} WhatsApp: clique_whatsapp`, f.dl);
      ok(f.dl.some((a) => a[0] === "event" && a[1] === "conversion" && a[2] === "AW-1234567890/WhAtsApp123"), `${w} WhatsApp: conversão do Ads`, f.dl);
      ok(f.fb.some((a) => a[0] === "track" && a[1] === "Contact"), `${w} WhatsApp: Contact no pixel`, f.fb);
    } else ok(false, `${w} botão do WhatsApp visível`);

    // 6. Cadastro de distribuidor enviado (Supabase falso em 8799): generate_lead, conversão e Lead.
    await t.p.goto(BASE + "/seja-distribuidor/"); await t.p.waitForTimeout(900);
    await t.p.fill("#d-nome", "Teste Medição"); await t.p.fill("#d-empresa", "Mercado Teste"); await t.p.fill("#d-tel", "31999990000");
    await t.p.fill("#d-email", "teste@exemplo.com"); await t.p.fill("#d-cidade", "Contagem");
    await t.p.selectOption("#d-uf", "MG"); await t.p.selectOption("#d-perfil", "Atacarejo");
    const consent = t.p.locator('form [name="consentimento"]').first();
    if (await consent.count()) await consent.check();
    await t.p.waitForTimeout(2700);
    await t.p.locator('#cadastro button[type="submit"]').click(); await t.p.waitForTimeout(1500);
    const st = await t.p.locator("#cadastro .status").textContent();
    ok(/enviada|enviado/i.test(st), `${w} cadastro enviado no Supabase falso`, st);
    f = await filas(t.p);
    ok(f.dl.some((a) => a[0] === "event" && a[1] === "generate_lead" && a[2] === "G-TESTE12345"), `${w} cadastro: generate_lead`, f.dl);
    ok(f.dl.some((a) => a[0] === "event" && a[1] === "conversion" && a[2] === "AW-1234567890/CadAstro123"), `${w} cadastro: conversão do Ads`, f.dl);
    ok(f.fb.some((a) => a[0] === "track" && a[1] === "Lead"), `${w} cadastro: Lead no pixel`, f.fb);
    const enviado = await t.p.evaluate(() => JSON.stringify(window.dataLayer.map((a) => Array.from(a))) + JSON.stringify(window.fbq.queue.map((a) => Array.from(a))));
    ok(!/teste@exemplo|Teste Medição|31999990000|Mercado Teste|Contagem/.test(enviado), `${w} nenhum dado do formulário vai para Google ou Meta`);

    ok(t.csp.length === 0, `${w} nenhum bloqueio da política de segurança`, t.csp);
    ok(t.erros.length === 0, `${w} sem erro de script`, t.erros);
    await t.c.close();

    // 7. Portal do representante: nenhuma medição, mesmo com tudo aceito.
    t = await contexto(b, w, "todos");
    await t.p.goto(BASE + "/representante/"); await t.p.waitForTimeout(900);
    ok(t.pedidos.length === 0 && (await t.p.evaluate(() => !window.fbq && !window.gtag)), `${w} portal sem medição`, t.pedidos);
    await t.c.close();
  }
  await b.close();
  console.log(`${total - falhas} de ${total} conferências certas`);
})();
