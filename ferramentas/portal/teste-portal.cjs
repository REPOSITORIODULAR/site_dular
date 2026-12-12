// Teste de ponta a ponta do portal do representante, contra o servidor de teste (mock-portal.cjs) e sob o CSP de produção.
// Uso: node mock-portal.cjs <pasta> &   depois   node teste-portal.cjs
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const crypto = require("crypto");
const SITE = "http://127.0.0.1:8770/representante/", API = "http://127.0.0.1:8799";
const VAZADA = "cavalo-vazado-na-internet-77";
const sha = crypto.createHash("sha1").update(VAZADA).digest("hex").toUpperCase();
const r = [], erros = [];
const ok = (nome, cond, extra) => r.push((cond ? "ok    " : "FALHA ") + nome + (cond || extra === undefined ? "" : " → " + extra));
const api = (c, corpo) => fetch(API + c, corpo ? { method: "POST", body: JSON.stringify(corpo), headers: { "Content-Type": "application/json", apikey: "t" } } : undefined).then((x) => x.json().catch(() => ({})));
const estado = () => api("/__teste/estado");

(async () => {
  const b = await chromium.launch();
  async function abrir(op) {
    op = op || {};
    const ctx = await b.newContext({ viewport: op.celular ? { width: 390, height: 844 } : { width: 1280, height: 860 }, hasTouch: !!op.celular, isMobile: !!op.celular, acceptDownloads: true });
    await ctx.route("https://api.pwnedpasswords.com/range/*", (rota) => {
      const prefixo = rota.request().url().split("/").pop();
      rota.fulfill({ status: 200, contentType: "text/plain", headers: { "Access-Control-Allow-Origin": "*" }, body: "0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n" + (prefixo === sha.slice(0, 5) ? sha.slice(5) + ":42\r\n" : "") });
    });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => erros.push("erro de página: " + e.message.slice(0, 160)));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erros.push("console: " + m.text().slice(0, 200)); });
    if (op.relogio) await p.clock.install();
    return p;
  }
  const h1 = (p) => p.locator("#portal h1").first().innerText();
  const esperarH1 = (p, texto) => p.waitForFunction((t) => { const h = document.querySelector("#portal h1"); return h && h.textContent.indexOf(t) >= 0; }, texto, { timeout: 8000 }).then(() => true, () => false);
  async function entrar(p, email, senha, lembrar) {
    await p.fill("#pt-email", email); await p.fill("#pt-senha", senha);
    if (lembrar) await p.check("#pt-lembrar");
    await p.click('#portal form button[type=submit]');
  }
  const ir = async (p, rota, titulo) => { await p.evaluate((x) => { location.hash = "#/" + x; }, rota); return esperarH1(p, titulo); };
  const toast = (p, texto) => p.waitForFunction((t) => [...document.querySelectorAll(".pt-toast")].some((x) => x.textContent.indexOf(t) >= 0), texto, { timeout: 8000 }).then(() => true, () => false);

  /* ---------- 1) Representante ---------- */
  await api("/__teste/zerar");
  let p = await abrir();
  const resp = await p.goto(SITE);
  const cab = resp.headers();
  ok("cabeçalhos: CSP, sem cache e sem indexação", /default-src 'self'/.test(cab["content-security-policy"] || "") && cab["cache-control"] === "no-store" && /noindex/.test(cab["x-robots-tag"] || "") && cab["referrer-policy"] === "no-referrer", JSON.stringify({ cc: cab["cache-control"], x: cab["x-robots-tag"], r: cab["referrer-policy"] }));
  ok("política própria do portal: só scripts do site, sem estilo embutido, conexões só com Supabase e conferência de senhas", /default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src http:\/\/127\.0\.0\.1:8799 https:\/\/api\.pwnedpasswords\.com;/.test(cab["content-security-policy"] || ""), cab["content-security-policy"]);
  ok("página do portal sem nenhum script embutido", await p.evaluate(() => [...document.scripts].every((s) => s.src || s.type === "application/json")));
  ok("tela de entrada", await esperarH1(p, "Entrar"), await h1(p));
  ok("sem cabeçalho nem rodapé do site, sem scripts do site", await p.evaluate(() => !document.querySelector("header.topo, footer.rodape, .cookies") && [...document.scripts].every((s) => !/site\.js|imersao\.js|portal-demo|portal-gestao/.test(s.src))));
  ok("campos com rótulo e preenchimento automático corretos", await p.evaluate(() => document.querySelector('label[for="pt-email"]') && document.getElementById("pt-email").autocomplete === "username" && document.getElementById("pt-senha").autocomplete === "current-password" && document.getElementById("pt-senha").type === "password"));
  await entrar(p, "rep@teste.dev", "senha-errada-123");
  await p.waitForSelector("#portal .pt-aviso.erro:not([hidden])");
  ok("senha errada: mensagem genérica e campo limpo", (await p.innerText("#portal .pt-aviso.erro")) === "E-mail ou senha incorretos." && (await p.inputValue("#pt-senha")) === "");
  await entrar(p, "naoexiste@teste.dev", "qualquer-senha-123");
  await p.waitForTimeout(400);
  ok("e-mail inexistente: mesma mensagem (não revela quem tem conta)", (await p.innerText("#portal .pt-aviso.erro")) === "E-mail ou senha incorretos.");
  await entrar(p, "rep@teste.dev", "senha-do-representante-1");
  ok("entra e mostra o início", await esperarH1(p, "Olá, Rita."), await h1(p));
  ok("sessão só na aba (sessionStorage), nada no localStorage", await p.evaluate(() => !!sessionStorage.getItem("dular.portal.sessao") && !localStorage.getItem("dular.portal.sessao")));
  ok("endereço sem token", !/token|senha/.test(p.url()), p.url());
  ok("início: comunicado, região e nome", await p.evaluate(() => /Bem-vindo ao portal/.test(document.body.innerText) && /Você atende: Grande BH/.test(document.body.innerText) && document.querySelector(".pt-quem").textContent === "Rita Representante"));
  ok("representante não vê o menu de gestão", await p.evaluate(() => !/Gestão da DULAR/.test(document.querySelector(".pt-lado").innerText)));
  ok("gestão bloqueada mesmo digitando o endereço", (await ir(p, "gestao", "Não foi possível abrir esta tela")) && /restrita à gestão/.test(await p.innerText("#portal .pt-aviso.erro")));

  ok("tabelas: só a da região e em vigor", (await ir(p, "tabelas", "Tabelas de preço")) && await p.evaluate(() => { const t = document.querySelector(".pt-miolo").innerText; return /Tabela Grande BH/.test(t) && !/Espírito Santo/.test(t) && !/vencida/.test(t); }));
  await p.click('.pt-miolo a[data-pt-rota^="tabelas/"]');
  ok("detalhe da tabela com faixas por volume", (await esperarH1(p, "Tabela Grande BH")) && await p.evaluate(() => { const t = document.querySelector(".pt-tabela").innerText; return /a partir de 10: R\$\s30,00/.test(t) && /a partir de 50: R\$\s27,50/.test(t) && /Desinfetante/.test(t); }), await p.evaluate(() => (document.querySelector(".pt-tabela") || {}).innerText));
  const [baixaTabela] = await Promise.all([p.waitForEvent("download"), p.click('.pt-cab button:has-text("Baixar arquivo")')]);
  ok("baixa o arquivo da tabela por link assinado", /tabela-bh\.pdf/.test(baixaTabela.suggestedFilename()), baixaTabela.suggestedFilename());

  await p.click('.pt-cab button:has-text("Fazer pedido com esta tabela")');
  ok("pedido: etapa de itens", await esperarH1(p, "Novo pedido"));
  const linhaAgua = p.locator(".pt-prod > li", { hasText: "Água Sanitária" });
  await linhaAgua.locator('button[aria-label^="Aumentar"]').click();
  ok("primeiro toque já vai para a quantidade mínima (10)", (await linhaAgua.locator("input").inputValue()) === "10" && /R\$\s30,00 cada/.test(await linhaAgua.innerText()) && /Faltam 40 para pagar R\$\s27,50 cada/.test(await linhaAgua.innerText()), await linhaAgua.innerText());
  await linhaAgua.locator("input").fill("60"); await linhaAgua.locator("input").blur();
  ok("60 unidades caem na faixa de 50 (R$ 27,50)", /R\$\s27,50 cada/.test(await linhaAgua.innerText()) && /1\.650,00/.test(await linhaAgua.innerText()), await linhaAgua.innerText());
  await p.locator(".pt-prod > li", { hasText: "Desinfetante" }).locator('button[aria-label^="Aumentar"]').click();
  await p.click('button:has-text("Adicionar item que não está na lista")');
  await p.fill("#pt-x-desc", "Sabão em barra"); await p.fill("#pt-x-emb", "5 un"); await p.fill("#pt-x-qtd", "4");
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /1\.691,90/.test(document.querySelector(".pt-barra-pedido").innerText));
  ok("barra do pedido: 3 itens e total só do que tem preço", /3 itens, parte a cotar/.test(await p.innerText(".pt-barra-pedido")), await p.innerText(".pt-barra-pedido"));
  await p.click('.pt-barra-pedido button:has-text("Continuar")');
  await p.waitForSelector("#pt-c-nome");
  ok("estado do cliente já vem com o do representante", (await p.inputValue("#pt-c-uf")) === "MG");
  await p.click('.pt-miolo form button[type=submit]');
  ok("cliente sem nome: aviso no campo", /Informe o nome/.test(await p.innerText("#pt-c-nome-erro")) && (await p.getAttribute("#pt-c-nome", "aria-invalid")) === "true");
  await p.fill("#pt-c-nome", "Mercado Teste Ltda"); await p.fill("#pt-c-cidade", "Betim"); await p.fill("#pt-c-doc", "11.111.111/1111-11");
  await p.click('.pt-miolo form button[type=submit]');
  ok("CNPJ inválido é barrado", /dígitos não batem/.test(await p.innerText("#pt-c-doc-erro")));
  await p.fill("#pt-c-doc", "34.807.607/0001-08");
  await p.click('.pt-miolo form button[type=submit]');
  await p.waitForSelector('button:has-text("Enviar pedido para a DULAR")');
  ok("conferência: total e aviso de itens a cotar", await p.evaluate(() => { const t = document.querySelector(".pt-tabela tfoot").innerText; return /sem os itens a cotar/.test(t) && /1\.691,90/.test(t); }), await p.evaluate(() => document.querySelector(".pt-tabela tfoot").innerText));
  await p.click('button:has-text("Enviar pedido para a DULAR")');
  ok("pedido enviado com número", await esperarH1(p, "Pedido nº 1001 enviado"), await h1(p));
  let e = await estado();
  ok("servidor gravou o pedido com o preço da faixa, não o da tela", e.pedidos.length === 1 && e.pedidos[0].total_estimado === 1691.9 && e.pedidos[0].cliente_cnpj === "34.807.607/0001-08", JSON.stringify(e.pedidos[0] || {}).slice(0, 200));
  ok("rascunho apagado depois do envio", await p.evaluate(() => !sessionStorage.getItem("dular.portal.rascunho")));
  await p.click('button:has-text("Ver o pedido")');
  ok("detalhe do pedido", (await esperarH1(p, "Pedido nº 1001")) && /Enviado/.test(await p.innerText(".pt-miolo .pt-tag")));
  await p.click('button:has-text("Cancelar pedido")'); await p.click('dialog[open] button.perigo');
  await p.waitForFunction(() => /Cancelado/.test((document.querySelector(".pt-miolo .pt-tag") || {}).textContent || ""));
  ok("cancelamento enquanto está como Enviado", (await estado()).pedidos[0].status === "cancelado");

  ok("materiais: só os publicados", (await ir(p, "materiais", "Materiais de venda")) && await p.evaluate(() => { const t = document.querySelector(".pt-miolo").innerText; return /Catálogo 2027/.test(t) && !/Rascunho/.test(t); }));
  const [baixaMat] = await Promise.all([p.waitForEvent("download"), p.click('button[aria-label="Baixar Catálogo 2027"]')]);
  await p.waitForTimeout(300); e = await estado();
  ok("download registrado", /catalogo\.pdf/.test(baixaMat.suggestedFilename()) && e.registros.some((x) => x.acao === "baixou_material" && x.alvo === "Catálogo 2027"), JSON.stringify(e.registros).slice(0, 200));
  ok("licitação: validade em destaque e atalho para a biblioteca", (await ir(p, "licitacao", "Licitação")) && await p.evaluate(() => /Vence em 12 dias/.test(document.querySelector(".pt-miolo").innerText) && !!document.querySelector('.pt-miolo a[href="/biblioteca-tecnica/"]')));
  ok("contatos encaminhados: só os meus, com telefone clicável", (await ir(p, "leads", "Contatos para atender")) && await p.evaluate(() => { const m = document.querySelector(".pt-miolo"); return /Atacado Teste/.test(m.innerText) && !/outra região/.test(m.innerText) && m.querySelector('a[href="tel:+5531988887777"]') && m.querySelector('a[href="mailto:lia@teste.dev"]'); }));
  await p.click('button:has-text("Já falei com este contato")');
  await p.waitForFunction(() => /Em contato/.test(document.querySelector(".pt-miolo").innerText));
  ok("representante atualiza a situação do contato", (await estado()).leads[0].status === "em_contato");

  ok("minha conta", (await ir(p, "conta", "Minha conta")) && /rep@teste\.dev/.test(await p.innerText(".pt-miolo")));
  await p.click('button:has-text("Alterar senha")');
  await p.fill("#pt-senha-atual", "senha-do-representante-1"); await p.fill("#pt-senha-nova", "curta"); await p.fill("#pt-senha-repete", "curta");
  await p.click('dialog[open] button[type=submit]');
  ok("senha curta é barrada", /pelo menos 12/.test(await p.innerText("#pt-senha-nova-erro")));
  await p.fill("#pt-senha-nova", "dular-representante-2027"); await p.fill("#pt-senha-repete", "dular-representante-2027");
  await p.click('dialog[open] button[type=submit]');
  ok("senha com o nome da empresa é barrada", /óbvias/.test(await p.innerText("#pt-senha-nova-erro")), await p.innerText("#pt-senha-nova-erro"));
  await p.fill("#pt-senha-nova", VAZADA); await p.fill("#pt-senha-repete", VAZADA);
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /vazamentos/.test(document.getElementById("pt-senha-nova-erro").textContent), null, { timeout: 8000 }).catch(() => {});
  ok("senha que aparece em vazamentos é barrada", /vazamentos/.test(await p.innerText("#pt-senha-nova-erro")), await p.innerText("#pt-senha-nova-erro"));
  await p.fill("#pt-senha-atual", "senha-errada-999"); await p.fill("#pt-senha-nova", "cavalo-bateria-grampo-certo"); await p.fill("#pt-senha-repete", "cavalo-bateria-grampo-certo");
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /não confere/.test(document.getElementById("pt-senha-atual-erro").textContent), null, { timeout: 8000 }).catch(() => {});
  ok("senha atual errada não troca nada", /não confere/.test(await p.innerText("#pt-senha-atual-erro")));
  await p.fill("#pt-senha-atual", "senha-do-representante-1");
  await p.click('dialog[open] button[type=submit]');
  ok("troca de senha concluída", await toast(p, "Senha alterada"));
  ok("pedidos de senha só para o Supabase e o serviço de vazamentos", (await estado()).chamadas.every((c) => !/senha|password=/.test(c)));

  await p.click('.pt-topo button:has-text("Sair")');
  ok("sair volta para a entrada e limpa a sessão", (await esperarH1(p, "Entrar")) && /Você saiu/.test(await p.innerText("#portal .pt-aviso.ok")) && await p.evaluate(() => !sessionStorage.getItem("dular.portal.sessao")));
  await p.goBack().catch(() => {}); await p.waitForTimeout(500);
  ok("voltar no navegador não reabre o portal", await p.evaluate(() => !document.querySelector(".pt-topo")));
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "rep@teste.dev", "senha-do-representante-1"); await p.waitForSelector("#portal .pt-aviso.erro:not([hidden])");
  ok("senha antiga deixou de valer", (await p.innerText("#portal .pt-aviso.erro")) === "E-mail ou senha incorretos.");
  await entrar(p, "rep@teste.dev", "cavalo-bateria-grampo-certo");
  ok("senha nova entra", await esperarH1(p, "Olá, Rita."));
  await p.reload();
  ok("recarregar a página mantém a sessão da aba", await esperarH1(p, "Olá, Rita."));
  await api("/__teste/expirar");
  ok("token vencido: renova sozinho e segue", (await ir(p, "tabelas", "Tabelas de preço")) && /Tabela Grande BH/.test(await p.innerText(".pt-miolo")) && (await estado()).chamadas.some((c) => /grant_type=refresh_token/.test(c)));
  await api("/__teste/derrubar");
  await p.evaluate(() => { location.hash = "#/materiais"; });
  ok("sessão encerrada no servidor: volta para a entrada com aviso", (await esperarH1(p, "Entrar")) && /Sua sessão terminou/.test(await p.innerText("#portal .pt-aviso.alerta")));
  await p.context().close();

  /* ---------- 2) Inatividade ---------- */
  await api("/__teste/zerar");
  p = await abrir({ relogio: true });
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "rep@teste.dev", "senha-do-representante-1"); await esperarH1(p, "Olá, Rita.");
  await p.clock.fastForward("28:30");
  ok("28 minutos parado: aviso antes de encerrar", await p.waitForSelector('dialog[open]:has-text("Você ainda está aí?")', { timeout: 4000 }).then(() => true, () => false));
  await p.click('dialog[open] button:has-text("Continuar conectado")');
  await p.clock.fastForward("05:00");
  ok("continuar conectado mantém a sessão", await p.evaluate(() => !!document.querySelector(".pt-topo")));
  await p.clock.fastForward("31:00");
  ok("30 minutos sem uso: sessão encerrada", (await esperarH1(p, "Entrar")) && /30 minutos sem uso/.test(await p.innerText("#portal .pt-aviso.alerta")));
  await p.context().close();

  /* ---------- 3) Acesso suspenso e recuperação ---------- */
  await api("/__teste/zerar");
  p = await abrir();
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "suspenso@teste.dev", "senha-do-suspenso-123");
  ok("acesso suspenso não entra", await esperarH1(p, "Acesso suspenso"));
  await p.click('button:has-text("Sair")'); await esperarH1(p, "Entrar");
  await p.click('button:has-text("Esqueci minha senha")'); await esperarH1(p, "Criar nova senha");
  await p.fill("#pt-email-rec", "qualquer@teste.dev"); await p.click('#portal form button[type=submit]');
  await p.waitForSelector("#portal .pt-aviso.ok:not([hidden])");
  e = await estado();
  ok("nova senha: resposta igual para qualquer e-mail e retorno para o portal", /Se este e-mail tiver acesso/.test(await p.innerText("#portal .pt-aviso.ok")) && e.enviados.includes("recover:qualquer@teste.dev:http://127.0.0.1:8770/representante/"), JSON.stringify(e.enviados));
  await p.goto(SITE + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid");
  ok("link vencido: aviso claro e endereço limpo", (await esperarH1(p, "Entrar")) && /link expirou/.test(await p.innerText("#portal .pt-aviso.alerta")) && !p.url().includes("error"), p.url());
  await p.context().close();

  /* ---------- 4) Convite ---------- */
  p = await abrir();
  await p.goto(SITE + "#token_hash=hash-vencido&type=invite");
  ok("convite: pede um clique antes de gastar o link, e tira o código do endereço", (await esperarH1(p, "Você foi convidado")) && !p.url().includes("token_hash"), p.url());
  await p.click('#portal button:has-text("Continuar")'); await p.waitForSelector("#portal .pt-aviso.erro:not([hidden])");
  ok("convite vencido: mensagem clara", /expirou ou já foi usado/.test(await p.innerText("#portal .pt-aviso.erro")));
  await p.goto("about:blank"); await p.goto(SITE + "#token_hash=hash-valido&type=invite");
  await esperarH1(p, "Você foi convidado"); await p.click('#portal button:has-text("Continuar")');
  ok("convite válido leva para criar a senha", await esperarH1(p, "Crie a sua senha"));
  await p.fill("#pt-nova", "abacate-violeta-trator-91"); await p.fill("#pt-repete", "abacate-violeta-trator-92");
  await p.click('#portal form button[type=submit]');
  ok("senhas diferentes são barradas", /precisam ser iguais/.test(await p.innerText("#pt-repete-erro")));
  await p.fill("#pt-repete", "abacate-violeta-trator-91"); await p.click('#portal form button[type=submit]');
  ok("depois de criar a senha, entra no portal", await esperarH1(p, "Olá, Nino."), await h1(p));
  ok("conta do convidado ficou com senha", (await estado()).usuarios.find((u) => u.email === "novo@teste.dev").temSenha);
  await p.context().close();
  // convite pelo formato padrão do Supabase (tokens no endereço)
  await api("/__teste/zerar");
  const s = await api("/auth/v1/verify", { type: "invite", token_hash: "hash-valido" });
  p = await abrir();
  await p.goto(SITE + "#access_token=" + s.access_token + "&refresh_token=" + s.refresh_token + "&expires_in=3600&token_type=bearer&type=invite");
  ok("tokens no endereço: somem na hora e abrem a criação de senha", (await esperarH1(p, "Crie a sua senha")) && !/access_token|refresh_token/.test(p.url()), p.url());
  ok("histórico do navegador não guarda o token", await p.evaluate(() => history.length <= 2 && !/token/.test(location.href)));
  await p.context().close();

  /* ---------- 5) Gestão: primeiro acesso exige duas etapas ---------- */
  await api("/__teste/zerar");
  p = await abrir();
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "gestor@teste.dev", "senha-da-gestao-forte-1", true);
  ok("gestor sem duas etapas é obrigado a ativar", await esperarH1(p, "Proteja o seu acesso"));
  ok("QR aparece como imagem (sem HTML injetado) e chave para digitar", await p.evaluate(() => { const i = document.querySelector(".pt-qr img"); return i && i.src.indexOf("data:image/svg+xml") === 0 && document.querySelector(".pt-codigo").textContent === "JBSWY3DPEHPK3PXP" && !document.querySelector(".pt-qr svg"); }));
  await p.fill("#pt-codigo-novo", "000000"); await p.click('#portal form button[type=submit]');
  await p.waitForSelector("#portal .pt-aviso.erro:not([hidden])");
  ok("código errado não ativa", /Código incorreto/.test(await p.innerText("#portal .pt-aviso.erro")));
  await p.fill("#pt-codigo-novo", "123456"); await p.click('#portal form button[type=submit]');
  ok("código certo abre o painel da gestão", await esperarH1(p, "Painel da gestão"), await h1(p));
  ok("gestão nunca fica guardada no aparelho, mesmo marcando manter conectado", await p.evaluate(() => !localStorage.getItem("dular.portal.sessao") && !!sessionStorage.getItem("dular.portal.sessao")));
  ok("arquivo da gestão só foi carregado agora", await p.evaluate(() => [...document.scripts].some((x) => /portal-gestao\.js/.test(x.src))));

  ok("regiões", await ir(p, "gestao-regioes", "Regiões"));
  await p.click('button:has-text("Nova região")'); await p.fill("#pt-f-nome", "Zona da Mata");
  await p.locator('dialog[open] label:has-text("MG") input').check(); await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Zona da Mata/.test(document.querySelector(".pt-miolo").innerText));
  ok("região criada", true);

  await ir(p, "gestao-representantes", "Representantes");
  await p.click('button:has-text("Novo cadastro")');
  await p.fill("#pt-f-nome", "Beto Novo"); await p.fill("#pt-f-email", "rep@teste.dev"); await p.click('dialog[open] button[type=submit]');
  await p.waitForSelector("dialog[open] .pt-aviso.erro:not([hidden])");
  ok("e-mail repetido é recusado", /Já existe um cadastro/.test(await p.innerText("dialog[open] .pt-aviso.erro")));
  await p.fill("#pt-f-email", "beto@teste.dev"); await p.locator('dialog[open] label:has-text("Grande BH") input').check(); await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Beto Novo/.test(document.querySelector(".pt-miolo").innerText));
  const linhaBeto = p.locator(".pt-lista > li", { hasText: "Beto Novo" });
  ok("cadastro novo aparece sem convite", /Sem convite/.test(await linhaBeto.innerText()) && /Grande BH/.test(await linhaBeto.innerText()));
  await linhaBeto.locator('button:has-text("Enviar convite")').click();
  await p.waitForFunction(() => /Convite enviado/.test(document.querySelector(".pt-miolo").innerText));
  ok("convite enviado pela função protegida", (await estado()).enviados.includes("convite:beto@teste.dev"));

  await ir(p, "gestao-tabelas", "Tabelas de preço");
  await p.click('button:has-text("Nova tabela")'); await p.fill("#pt-f-titulo", "Tabela nova de teste");
  await p.locator('dialog[open] label:has-text("Publicar para os representantes") input').check();
  await p.click('dialog[open] button[type=submit]'); await p.waitForSelector("dialog[open] .pt-aviso.erro:not([hidden])");
  ok("não publica tabela sem região", /pelo menos uma região/.test(await p.innerText("dialog[open] .pt-aviso.erro")));
  await p.locator('dialog[open] label:has-text("Grande BH") input').check();
  await p.setInputFiles("#pt-f-arquivo", { name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await p.click('dialog[open] button[type=submit]'); await p.waitForFunction(() => /Formato não aceito/.test(document.querySelector("dialog[open] .pt-aviso.erro").textContent));
  ok("arquivo de formato não permitido é recusado antes do envio", true);
  await p.setInputFiles("#pt-f-arquivo", { name: "Tabela Janeiro.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste") });
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Tabela nova de teste/.test(document.querySelector(".pt-miolo").innerText));
  e = await estado();
  ok("tabela criada com arquivo em caminho aleatório", e.tabelas.some((t) => t.titulo === "Tabela nova de teste" && /^tabelas\/[0-9a-f-]{36}\.pdf$/.test(t.arquivo_path) && t.arquivo_nome === "Tabela Janeiro.pdf" && t.regioes.includes("g1")) && e.enviados.some((x) => /^arquivo:portal\/tabelas\/[0-9a-f-]{36}\.pdf:14$/.test(x)), JSON.stringify(e.enviados));
  await p.locator(".pt-lista > li", { hasText: "Tabela nova de teste" }).locator('button:has-text("Itens e preços")').click();
  await esperarH1(p, "Itens de Tabela nova de teste");
  await p.fill("#pt-gt-itens", "Produto;Embalagem;Vendido por;Quantidade mínima;Preço\nÁgua Sanitária;1 L;caixa com 12;1;28,90\nÁgua Sanitária;1 L;caixa com 12;50;R$ 26,50\nlinha quebrada;;;x;");
  await p.click('button:has-text("Conferir")');
  ok("itens colados: confere e aponta a linha com problema", /2 linhas prontas/.test(await p.innerText(".pt-miolo form .pt-aviso:not(.erro)")) && /problema: 4/.test(await p.innerText(".pt-miolo form .pt-aviso:not(.erro)")), await p.innerText(".pt-miolo form .pt-aviso:not(.erro)"));
  await p.fill("#pt-gt-itens", "Água Sanitária;1 L;caixa com 12;1;28,90\nÁgua Sanitária;1 L;caixa com 12;50;R$ 26,50");
  await p.click('.pt-miolo form button[type=submit]'); await p.click('dialog[open] button:has-text("Substituir")');
  const tItens = await toast(p, "2 itens salvos"); e = await estado();
  ok("itens salvos com preço lido certo e ligados ao catálogo", tItens && e.itens.filter((i) => i.preco === 26.5 && i.qtd_minima === 50 && i.produto_slug === "agua-sanitaria").length === 1, tItens + " | " + JSON.stringify(e.itens.slice(-3)));

  await ir(p, "gestao-materiais", "Materiais e documentos");
  await p.click('button:has-text("Novo documento")'); await p.fill("#pt-f-titulo", "Alvará"); await p.fill("#pt-f-link", "javascript:alert(1)");
  await p.click('dialog[open] button[type=submit]'); await p.waitForSelector("dialog[open] .pt-aviso.erro:not([hidden])");
  ok("link que não é https é recusado", /https:\/\//.test(await p.innerText("dialog[open] .pt-aviso.erro")));
  await p.fill("#pt-f-link", "https://example.com/alvara"); await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Alvará/.test(document.querySelector(".pt-miolo").innerText));
  ok("documento de licitação criado", (await estado()).materiais.some((m) => m.titulo === "Alvará" && m.secao === "licitacao"));

  await ir(p, "gestao-comunicados", "Comunicados");
  await p.click('button:has-text("Novo comunicado")'); await p.fill("#pt-f-titulo", "<img src=x onerror=alert(1)>Reajuste"); await p.fill("#pt-f-corpo", "Texto <script>alert(1)</script> do comunicado.");
  await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Reajuste/.test(document.querySelector(".pt-miolo").innerText));
  ok("texto digitado nunca vira HTML", await p.evaluate(() => !document.querySelector(".pt-miolo img, .pt-miolo script") && /<img src=x/.test(document.querySelector(".pt-miolo").innerText)));

  await ir(p, "gestao-atendimento", "Atendimento do site");
  await p.click('.pt-lista button:has-text("Abrir")');
  await p.waitForSelector("dialog[open] #pt-f-status");
  ok("atendimento mostra os dados do contato", /caio@teste\.dev/.test(await p.innerText("dialog[open]")));
  await p.selectOption("#pt-f-status", "resolvido"); await p.fill("#pt-f-anotacao", "Respondido por telefone."); await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Resolvido/.test(document.querySelector(".pt-miolo").innerText));
  ok("situação do contato atualizada", true);
  await p.click('.pt-chip:has-text("Trabalhe Conosco")'); await esperarH1(p, "Atendimento do site");
  await p.waitForFunction(() => /Cida Candidata/.test(document.querySelector(".pt-miolo").innerText));
  await p.click('.pt-lista button:has-text("Abrir")');
  const [cv] = await Promise.all([p.waitForEvent("download"), p.click('dialog[open] button:has-text("Abrir currículo")')]);
  ok("currículo abre por link assinado", /curriculo-cida-candidata\.pdf/.test(cv.suggestedFilename()), cv.suggestedFilename());
  await p.keyboard.press("Escape");
  await p.click('.pt-chip:has-text("Seja distribuidor")');
  await p.waitForFunction(() => /Lead de outra região/.test(document.querySelector(".pt-miolo").innerText));
  await p.locator(".pt-lista > li", { hasText: "Lead de outra região" }).locator('button:has-text("Abrir")').click();
  await p.selectOption("#pt-f-representante_id", "r-rep"); await p.click('dialog[open] button[type=submit]');
  await p.waitForFunction(() => /Com Rita Representante/.test(document.querySelector(".pt-miolo").innerText));
  ok("lead encaminhado ao representante", (await estado()).leads.find((l) => l.id === "l2").representante_id === "r-rep");
  ok("registros de acesso", (await ir(p, "gestao-registros", "Registros de acesso")) && /Entrou no portal/.test(await p.innerText(".pt-miolo")));
  ok("pedidos da gestão (vazio)", (await ir(p, "gestao-pedidos", "Pedidos")) && /Nenhum pedido aqui/.test(await p.innerText(".pt-miolo")));
  await p.context().close();

  /* ---------- 6) Gestão com duas etapas já ativas ---------- */
  p = await abrir();
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "gestor2@teste.dev", "senha-da-gestao-forte-2");
  ok("gestor com duas etapas: pede o código", await esperarH1(p, "Verificação em duas etapas"));
  await p.fill("#pt-codigo", "111111"); await p.click('#portal form button[type=submit]'); await p.waitForSelector("#portal .pt-aviso.erro:not([hidden])");
  ok("código errado não entra", /Código incorreto/.test(await p.innerText("#portal .pt-aviso.erro")));
  await p.fill("#pt-codigo", "123456"); await p.click('#portal form button[type=submit]');
  ok("código certo entra no painel", await esperarH1(p, "Painel da gestão"));
  await p.context().close();

  /* ---------- 7) Celular ---------- */
  await api("/__teste/zerar");
  p = await abrir({ celular: true });
  await p.goto(SITE); await esperarH1(p, "Entrar");
  await entrar(p, "rep@teste.dev", "senha-do-representante-1"); await esperarH1(p, "Olá, Rita.");
  ok("celular: atalhos embaixo, menu lateral escondido", await p.evaluate(() => getComputedStyle(document.querySelector(".pt-abas")).display !== "none" && getComputedStyle(document.querySelector(".pt-lado")).display === "none"));
  let estouro = [];
  for (const rota of ["inicio", "tabelas", "tabelas/t1", "pedido/t1", "pedidos", "materiais", "licitacao", "leads", "conta"]) {
    await p.evaluate((x) => { location.hash = "#/" + x; }, rota); await p.waitForTimeout(450);
    const larg = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (larg > 1) estouro.push(rota + " +" + larg + "px");
    const pequenos = await p.evaluate(() => [...document.querySelectorAll("#portal button, #portal a.pt-btn, #portal .pt-nav a, #portal .pt-abas a")].filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && (b.height < 36 || b.width < 36); }).map((x) => (x.textContent || x.getAttribute("aria-label") || "").trim().slice(0, 20)));
    if (pequenos.length) estouro.push(rota + " alvo pequeno: " + pequenos.slice(0, 3).join("/"));
  }
  ok("celular: nenhuma tela estoura a largura e os botões têm tamanho de toque", estouro.length === 0, estouro.join("; "));
  await p.click('.pt-abas button[aria-controls="pt-mais"]');
  ok("celular: Mais abre o restante do menu", await p.evaluate(() => !document.getElementById("pt-mais").hidden && /Minha conta/.test(document.getElementById("pt-mais").innerText)));
  await p.keyboard.press("Escape");
  ok("celular: Esc fecha o menu", await p.evaluate(() => document.getElementById("pt-mais").hidden));
  await p.context().close();

  await b.close();
  ok("nenhum erro de script nem bloqueio do CSP durante todo o roteiro", erros.length === 0, erros.slice(0, 6).join(" | "));
  console.log(r.join("\n"));
  console.log("\n" + r.filter((x) => x.startsWith("ok")).length + " de " + r.length + " conferências certas");
  process.exit(r.some((x) => x.startsWith("FALHA")) ? 1 : 0);
})().catch((e) => { console.log(r.join("\n")); console.error("\nROTEIRO INTERROMPIDO: " + e.message.split("\n").slice(0, 6).join("\n")); process.exit(2); });
