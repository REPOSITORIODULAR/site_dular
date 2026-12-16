// Servidor de teste do portal do representante.
//   - porta 8770: serve a pasta gerada, aplicando os cabeçalhos do arquivo _headers (CSP de produção incluído);
//   - porta 8799: imita as rotas do Supabase que o portal usa (auth, rest, storage, functions), com dados só de teste.
// Uso: node mock-portal.cjs <pasta-do-site>
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PASTA = path.resolve(process.argv[2] || ".");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".pdf": "application/pdf", ".ttf": "font/ttf", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png" };

/* ---------- site estático com _headers ---------- */
function regras() {
  const blocos = []; let atual = null;
  let txt = ""; try { txt = fs.readFileSync(path.join(PASTA, "_headers"), "utf8"); } catch (e) { return blocos; }
  txt.split("\n").forEach((l) => {
    if (!l.trim() || l.trim().startsWith("#")) return;
    if (!/^\s/.test(l)) { atual = { padrao: l.trim(), cab: {} }; blocos.push(atual); } else if (atual) { const k = l.indexOf(":"); atual.cab[l.slice(0, k).trim()] = l.slice(k + 1).trim(); }
  });
  return blocos;
}
const casa = (padrao, c) => (padrao.endsWith("/*") ? c.startsWith(padrao.slice(0, -1)) || c === padrao.slice(0, -2) : padrao === c);
http.createServer((req, res) => {
  const c = decodeURIComponent(req.url.split("?")[0]);
  let arq = path.join(PASTA, c);
  if (!arq.startsWith(PASTA)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(arq) && fs.statSync(arq).isDirectory()) arq = path.join(arq, "index.html");
  if (!fs.existsSync(arq)) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("404"); return; }
  const cab = { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream" };
  // Como nas hospedagens: regras que casam se somam; duas políticas de conteúdo valem ao mesmo tempo.
  const politicas = [];
  regras().forEach((r) => { if (!casa(r.padrao, c)) return; Object.keys(r.cab).forEach((k) => { if (k === "Content-Security-Policy") politicas.push(r.cab[k].replace("; upgrade-insecure-requests", "")); else cab[k] = r.cab[k]; }); });
  delete cab["Strict-Transport-Security"];
  if (politicas.length) cab["Content-Security-Policy"] = politicas;
  res.writeHead(200, cab); fs.createReadStream(arq).pipe(res);
}).listen(8770, "127.0.0.1");

/* ---------- dados de teste ---------- */
// Datas no fuso de Brasília, como no banco (privado.hoje()).
const dia = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + n * 86400000));
const hoje = () => dia(0);
const id = () => crypto.randomUUID();
let E;
function zerar() {
  E = {
    usuarios: {
      "rep@teste.dev": { id: "u-rep", senha: "senha-do-representante-1", fatores: [] },
      "gestor@teste.dev": { id: "u-adm", senha: "senha-da-gestao-forte-1", fatores: [] },
      "gestor2@teste.dev": { id: "u-adm2", senha: "senha-da-gestao-forte-2", fatores: [{ id: "f-pronto", status: "verified", factor_type: "totp" }] },
      "novo@teste.dev": { id: "u-novo", senha: null, fatores: [] },
      "suspenso@teste.dev": { id: "u-sus", senha: "senha-do-suspenso-123", fatores: [] },
    },
    sessoes: {}, expirarAntesDe: 0, chamadas: [], enviados: [],
    reps: [
      { id: "r-rep", user_id: "u-rep", email: "rep@teste.dev", nome: "Rita Representante", telefone: "(31) 90000-0000", empresa: "Rita Representações", cnpj: null, cidade: "Contagem", uf: "MG", papel: "representante", ativo: true, regioes: ["g1"], convidado_em: null, ultimo_acesso_em: null, confirmado: true },
      { id: "r-adm", user_id: "u-adm", email: "gestor@teste.dev", nome: "Gil Gestor", telefone: null, empresa: "DULAR", cnpj: null, cidade: null, uf: null, papel: "admin", ativo: true, regioes: [], confirmado: true },
      { id: "r-adm2", user_id: "u-adm2", email: "gestor2@teste.dev", nome: "Gina Gestora", telefone: null, empresa: "DULAR", cnpj: null, cidade: null, uf: null, papel: "admin", ativo: true, regioes: [], confirmado: true },
      { id: "r-novo", user_id: "u-novo", email: "novo@teste.dev", nome: "Nino Novato", telefone: null, empresa: null, cnpj: null, cidade: null, uf: "MG", papel: "representante", ativo: true, regioes: ["g1"], confirmado: false },
      { id: "r-sus", user_id: "u-sus", email: "suspenso@teste.dev", nome: "Sara Suspensa", telefone: null, empresa: null, cnpj: null, cidade: null, uf: null, papel: "representante", ativo: false, regioes: [], confirmado: true },
    ],
    regioes: [{ id: "g1", nome: "Grande BH", ufs: ["MG"], ativa: true }, { id: "g2", nome: "Espírito Santo", ufs: ["ES"], ativa: true }],
    tabelas_preco: [
      { id: "t1", titulo: "Tabela Grande BH", descricao: "Pedido mínimo de 10 caixas.", vigencia_inicio: dia(-10), vigencia_fim: dia(30), todas_regioes: false, publicada: true, arquivo_path: "tabelas/11111111-1111-4111-8111-111111111111.pdf", arquivo_nome: "tabela-bh.pdf", arquivo_tamanho: 204800, regioes: ["g1"], created_at: dia(-10) },
      { id: "t2", titulo: "Tabela Espírito Santo", descricao: null, vigencia_inicio: dia(-10), vigencia_fim: null, todas_regioes: false, publicada: true, arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null, regioes: ["g2"], created_at: dia(-9) },
      { id: "t3", titulo: "Tabela vencida", descricao: null, vigencia_inicio: dia(-90), vigencia_fim: dia(-1), todas_regioes: true, publicada: true, arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null, regioes: [], created_at: dia(-90) },
    ],
    tabela_preco_itens: [
      { id: "i1", tabela_id: "t1", produto_slug: "agua-sanitaria", descricao: "Água Sanitária", embalagem: "1 L", unidade_venda: "caixa com 12", qtd_minima: 10, preco: 30 },
      { id: "i2", tabela_id: "t1", produto_slug: "agua-sanitaria", descricao: "Água Sanitária", embalagem: "1 L", unidade_venda: "caixa com 12", qtd_minima: 50, preco: 27.5 },
      { id: "i3", tabela_id: "t1", produto_slug: "desinfetante", descricao: "Desinfetante", embalagem: "2 L", unidade_venda: "caixa com 6", qtd_minima: 1, preco: 41.9 },
      { id: "i4", tabela_id: "t2", produto_slug: "desinfetante", descricao: "Desinfetante", embalagem: "2 L", unidade_venda: "caixa com 6", qtd_minima: 1, preco: 99 },
    ],
    produtos: [{ slug: "agua-sanitaria", nome: "Água Sanitária", embalagens: ["1 L", "2 L"], versoes: [], publicado: true, ordem: 1 }, { slug: "desinfetante", nome: "Desinfetante", embalagens: ["2 L"], versoes: [], publicado: true, ordem: 2 }],
    materiais: [
      { id: "m1", secao: "vendas", categoria: "Catálogo", titulo: "Catálogo 2027", descricao: "Todas as linhas.", arquivo_path: "vendas/22222222-2222-4222-8222-222222222222.pdf", arquivo_nome: "catalogo.pdf", arquivo_tamanho: 1048576, link: null, validade: null, produto_slug: null, publicado: true, updated_at: new Date().toISOString() },
      { id: "m2", secao: "vendas", categoria: "Campanha", titulo: "Rascunho que o representante não vê", descricao: null, arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null, link: "https://example.com/x", validade: null, produto_slug: null, publicado: false, updated_at: new Date().toISOString() },
      { id: "m3", secao: "licitacao", categoria: "Certidões", titulo: "Certidão federal", descricao: null, arquivo_path: "licitacao/33333333-3333-4333-8333-333333333333.pdf", arquivo_nome: "certidao.pdf", arquivo_tamanho: 51200, link: null, validade: dia(12), produto_slug: null, publicado: true, updated_at: new Date().toISOString() },
    ],
    comunicados: [{ id: "c1", titulo: "Bem-vindo ao portal", corpo: "Primeira linha.\nSegunda linha.", fixado: true, publicado: true, publicado_em: new Date().toISOString(), created_at: new Date().toISOString() }],
    pedidos: [], pedido_itens: [], numero: 1000,
    parceiros_leads: [{ id: "l1", nome: "Lia Lead", empresa: "Atacado Teste", cnpj: null, cidade: "Betim", uf: "MG", perfil: "Atacadista", telefone: "(31) 98888-7777", email: "lia@teste.dev", mensagem: "Quero a tabela.", origem: null, status: "novo", anotacao: "Ligar à tarde.", representante_id: "r-rep", created_at: new Date().toISOString() },
      { id: "l2", nome: "Lead de outra região", empresa: "Outro", cnpj: null, cidade: "Vitória", uf: "ES", perfil: "Distribuidor", telefone: "", email: "x@teste.dev", mensagem: null, origem: null, status: "novo", anotacao: null, representante_id: null, created_at: new Date().toISOString() }],
    contatos: [{ id: "a1", motivo: "SAC", nome: "Caio Contato", email: "caio@teste.dev", telefone: "(31) 3333-0000", empresa: null, cidade: "BH", uf: "MG", produto: null, lote: null, validade: null, mensagem: "Olá.", status: "novo", anotacao: null, created_at: new Date().toISOString() }],
    candidaturas: [{ id: "k1", nome: "Cida Candidata", email: "cida@teste.dev", telefone: "(31) 97777-0000", cidade: "Neves", uf: "MG", area: "Produção e envase", mensagem: null, curriculo_arquivo: "site/2026-12/abcdefghij.pdf", curriculo_link: null, status: "novo", anotacao: null, created_at: new Date().toISOString() }],
    portal_registros: [],
  };
}
zerar();

/* ---------- sessões ---------- */
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function novaSessao(email, aal, sid) {
  const u = E.usuarios[email]; sid = sid || id();
  const refresh = id();
  E.sessoes[sid] = { email: email, aal: aal, refresh: refresh, criada: Date.now(), viva: true };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: "cab." + b64({ sub: u.id, email: email, aal: aal, exp: exp, sid: sid, emitido: Date.now() }) + ".ass", token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: refresh, user: usuarioPublico(email) };
}
const usuarioPublico = (email) => ({ id: E.usuarios[email].id, email: email, factors: E.usuarios[email].fatores.map((f) => ({ id: f.id, status: f.status, factor_type: "totp", friendly_name: "Portal DULAR" })) });
function quem(req) {
  const m = /^Bearer cab\.([^.]+)\.ass$/.exec(req.headers.authorization || "");
  if (!m) return null;
  let c; try { c = JSON.parse(Buffer.from(m[1], "base64url").toString()); } catch (e) { return null; }
  const s = E.sessoes[c.sid];
  if (!s || !s.viva || c.emitido < E.expirarAntesDe) return null;
  const rep = E.reps.find((r) => r.user_id === c.sub) || null;
  const temFator = E.usuarios[c.email].fatores.some((f) => f.status === "verified");
  return { email: c.email, sid: c.sid, aal: c.aal, usuario: E.usuarios[c.email], rep: rep, temFator: temFator,
    liberado: !!rep && rep.ativo && (c.aal === "aal2" || !temFator), admin: !!rep && rep.ativo && rep.papel === "admin" && c.aal === "aal2" };
}

/* ---------- respostas ---------- */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-upsert, cache-control, prefer", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Max-Age": "600" };
const json = (res, status, corpo) => { res.writeHead(status, Object.assign({ "Content-Type": "application/json" }, CORS)); res.end(corpo === undefined ? "" : JSON.stringify(corpo)); };
const erroAuth = (res, status, codigo) => json(res, status, { code: status, error_code: codigo, msg: codigo });
const erroBanco = (res, mensagem) => json(res, 400, { code: "P0001", message: mensagem, details: null, hint: null });
const negado = (res) => json(res, 403, { code: "42501", message: "permission denied", details: null, hint: null });
const lerCorpo = (req) => new Promise((ok) => { const p = []; req.on("data", (d) => p.push(d)); req.on("end", () => { const b = Buffer.concat(p); let j = null; try { j = JSON.parse(b.toString() || "null"); } catch (e) { j = null; } ok({ json: j, bytes: b.length }); }); });

/* ---------- regras de visibilidade (imitam as do banco) ---------- */
const emVigor = (t) => t.vigencia_inicio <= hoje() && (!t.vigencia_fim || t.vigencia_fim >= hoje());
const veTabela = (t, q) => q.admin || (q.liberado && t.publicada && emVigor(t) && (t.todas_regioes || t.regioes.some((r) => q.rep.regioes.includes(r))));
const VER = {
  comunicados: (l, q) => q.admin || (q.liberado && l.publicado),
  tabelas_preco: veTabela,
  tabela_preco_itens: (l, q) => { const t = E.tabelas_preco.find((x) => x.id === l.tabela_id); return !!t && veTabela(t, q); },
  produtos: () => true,
  materiais: (l, q) => q.admin || (q.liberado && l.publicado),
  pedidos: (l, q) => q.admin || (q.liberado && l.representante_id === q.rep.id),
  parceiros_leads: (l, q) => q.admin || (q.liberado && l.representante_id === q.rep.id),
  contatos: (l, q) => q.admin, candidaturas: (l, q) => q.admin, portal_registros: (l, q) => q.admin,
  regioes: (l, q) => q.admin || q.liberado,
};
const nomeRegiao = (r) => (E.regioes.find((x) => x.id === r) || {}).nome;
const ENFEITE = {
  tabelas_preco: (t) => Object.assign({}, t, { tabela_preco_regioes: t.regioes.map((r) => ({ regiao_id: r, regioes: { nome: nomeRegiao(r) } })), tabela_preco_itens: [{ count: E.tabela_preco_itens.filter((i) => i.tabela_id === t.id).length }] }),
  pedidos: (p) => { const r = E.reps.find((x) => x.id === p.representante_id) || {}; const t = E.tabelas_preco.find((x) => x.id === p.tabela_id);
    return Object.assign({}, p, { pedido_itens: E.pedido_itens.filter((i) => i.pedido_id === p.id), tabelas_preco: t ? { titulo: t.titulo } : null, representantes: { nome: r.nome, email: r.email, telefone: r.telefone, empresa: r.empresa } }); },
  parceiros_leads: (l) => { const r = E.reps.find((x) => x.id === l.representante_id); return Object.assign({}, l, { representantes: r ? { nome: r.nome } : null }); },
  portal_registros: (l) => { const r = E.reps.find((x) => x.id === l.representante_id); return Object.assign({}, l, { representantes: r ? { nome: r.nome } : null }); },
};
function filtrar(linhas, params) {
  let saida = linhas;
  params.forEach((v, k) => {
    if (["select", "order", "limit", "or"].includes(k)) return;
    const m = /^(eq|is|lte|gte)\.(.*)$/.exec(v); if (!m) return;
    const alvo = m[1] === "is" ? (m[2] === "true" ? true : m[2] === "false" ? false : null) : m[2];
    saida = saida.filter((l) => (m[1] === "lte" ? String(l[k]) <= alvo : m[1] === "gte" ? String(l[k]) >= alvo : String(l[k]) === String(alvo) || l[k] === alvo));
  });
  const ordem = params.get("order");
  if (ordem) ordem.split(",").reverse().forEach((o) => { const [c, d] = o.split("."); saida = saida.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (d === "desc" ? -1 : 1)); });
  return saida;
}

/* ---------- funções do banco ---------- */
const RPC = {
  portal_inicio(q) {
    if (!q.rep) return { situacao: "sem_cadastro" };
    if (!q.rep.ativo) return { situacao: "suspenso" };
    const sit = q.temFator && q.aal !== "aal2" ? "falta_etapa" : q.rep.papel === "admin" && !q.temFator ? "gestor_sem_etapa" : "ok";
    if (sit === "ok") { q.rep.ultimo_acesso_em = new Date().toISOString(); E.portal_registros.push({ id: E.portal_registros.length + 1, acao: "acesso", alvo: null, representante_id: q.rep.id, created_at: new Date().toISOString() }); }
    const r = q.rep;
    return { situacao: sit, papel: r.papel, etapa: q.temFator, aal: q.aal, eu: { id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, empresa: r.empresa, cnpj: r.cnpj, cidade: r.cidade, uf: r.uf }, regioes: r.regioes.map((g) => ({ id: g, nome: nomeRegiao(g) })) };
  },
  portal_registrar(q, a) { E.portal_registros.push({ id: E.portal_registros.length + 1, acao: a.p_acao, alvo: a.p_alvo || null, representante_id: q.rep && q.rep.id, created_at: new Date().toISOString() }); return null; },
  portal_enviar_pedido(q, a) {
    if (!q.liberado) throw 403;
    const p = a.p; if (!Array.isArray(p.itens) || !p.itens.length) throw "Inclua pelo menos um item no pedido.";
    const t = p.tabela_id ? E.tabelas_preco.find((x) => x.id === p.tabela_id) : null;
    if (p.tabela_id && (!t || !veTabela(t, q))) throw "Esta tabela de preços não está disponível para a sua região ou saiu de vigência. Atualize a página.";
    const ped = { id: id(), numero: ++E.numero, representante_id: q.rep.id, tabela_id: p.tabela_id || null, cliente_nome: p.cliente_nome, cliente_cnpj: p.cliente_cnpj || null, cliente_cidade: p.cliente_cidade, cliente_uf: p.cliente_uf, cliente_contato: p.cliente_contato || null, condicao_pagamento: p.condicao_pagamento || null, observacoes: p.observacoes || null, status: "enviado", resposta: null, total_estimado: null, status_em: null, created_at: new Date().toISOString() };
    let total = 0, com = 0; const linhas = [];
    for (const i of p.itens) {
      if (i.item_id) {
        const base = E.tabela_preco_itens.find((x) => x.id === i.item_id && x.tabela_id === p.tabela_id); if (!base) throw "Um dos itens não faz parte desta tabela de preços. Atualize a página.";
        const faixa = E.tabela_preco_itens.filter((x) => x.tabela_id === p.tabela_id && x.descricao === base.descricao && x.embalagem === base.embalagem && x.qtd_minima <= i.quantidade).sort((x, y) => y.qtd_minima - x.qtd_minima)[0];
        if (!faixa) throw "A quantidade mínima de " + base.descricao + " é " + base.qtd_minima + ".";
        linhas.push({ id: id(), pedido_id: ped.id, descricao: faixa.descricao, embalagem: faixa.embalagem, unidade: faixa.unidade_venda, quantidade: i.quantidade, preco_unitario: faixa.preco }); total += faixa.preco * i.quantidade; com++;
      } else linhas.push({ id: id(), pedido_id: ped.id, descricao: i.descricao, embalagem: i.embalagem || null, unidade: i.unidade || "unidade", quantidade: i.quantidade, preco_unitario: null });
    }
    ped.total_estimado = com ? total : null; E.pedidos.push(ped); E.pedido_itens.push(...linhas);
    return { id: ped.id, numero: ped.numero, total_estimado: ped.total_estimado, itens_sem_preco: linhas.length - com };
  },
  portal_cancelar_pedido(q, a) { const p = E.pedidos.find((x) => x.id === a.p_id && q.rep && x.representante_id === q.rep.id && x.status === "enviado"); if (!p) throw "Este pedido já foi recebido pela DULAR. Para cancelar, fale com o comercial."; p.status = "cancelado"; p.status_em = new Date().toISOString(); return null; },
  portal_atualizar_lead(q, a) { const l = E.parceiros_leads.find((x) => x.id === a.p_id && q.rep && x.representante_id === q.rep.id); if (!l) throw "Este contato não está mais com você."; l.status = a.p_status; return null; },
  gestao_resumo(q) { if (!q.admin) throw 403; return { pedidos: E.pedidos.filter((p) => p.status === "enviado").length, contatos: E.contatos.filter((c) => c.status === "novo").length, leads: E.parceiros_leads.filter((c) => c.status === "novo").length, candidaturas: E.candidaturas.filter((c) => c.status === "novo").length, representantes: E.reps.filter((r) => r.ativo && r.papel === "representante").length, documentos_vencendo: E.materiais.filter((m) => m.publicado && m.validade && m.validade <= dia(30)).length }; },
  gestao_representantes(q) { if (!q.admin) throw 403; return E.reps.map((r) => ({ id: r.id, email: r.email, nome: r.nome, telefone: r.telefone, empresa: r.empresa, cnpj: r.cnpj, cidade: r.cidade, uf: r.uf, papel: r.papel, ativo: r.ativo, conta: !r.user_id ? "sem_convite" : r.confirmado ? "ativa" : "convidado", etapa: !!(r.user_id && E.usuarios[r.email] && E.usuarios[r.email].fatores.some((f) => f.status === "verified")), eu: r.id === q.rep.id, convidado_em: r.convidado_em || null, ultimo_acesso_em: r.ultimo_acesso_em || null, regioes: r.regioes })); },
  gestao_salvar_representante(q, a) {
    if (!q.admin) throw 403; const p = a.p;
    if (E.reps.some((r) => r.email === p.email && r.id !== p.id)) throw "Já existe um cadastro com este e-mail.";
    let r = p.id ? E.reps.find((x) => x.id === p.id) : null;
    if (!r) { r = { id: id(), user_id: null, confirmado: false, regioes: [] }; E.reps.push(r); }
    Object.assign(r, { email: p.email, nome: p.nome, telefone: p.telefone || null, empresa: p.empresa || null, cnpj: p.cnpj || null, cidade: p.cidade || null, uf: p.uf || null, papel: p.papel, ativo: p.ativo !== false, regioes: p.regioes || [] });
    return r.id;
  },
  gestao_liberar_convite(q, a) { if (!q.admin) throw 403; const r = E.reps.find((x) => x.id === a.p_id); if (r.confirmado) throw "Esta pessoa já ativou a conta."; return { email: r.email, nome: r.nome }; },
  gestao_encerrar_sessoes(q) { if (!q.admin) throw 403; return null; }, gestao_redefinir_etapa(q) { if (!q.admin) throw 403; return null; },
  gestao_remover_representante(q, a) { if (!q.admin) throw 403; E.reps = E.reps.filter((r) => r.id !== a.p_id); return null; },
  gestao_substituir_itens(q, a) { if (!q.admin) throw 403; E.tabela_preco_itens = E.tabela_preco_itens.filter((i) => i.tabela_id !== a.p_tabela).concat(a.p_itens.map((i) => Object.assign({ id: id(), tabela_id: a.p_tabela }, i))); return a.p_itens.length; },
};

/* ---------- servidor que imita o Supabase ---------- */
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), c = u.pathname, corpo = await lerCorpo(req);
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); res.end(); return; }
  if (c === "/__teste/zerar") { zerar(); return json(res, 200, {}); }
  if (c === "/__teste/expirar") { E.expirarAntesDe = Date.now() + 1; return json(res, 200, {}); }
  if (c === "/__teste/derrubar") { Object.values(E.sessoes).forEach((s) => { s.viva = false; }); return json(res, 200, {}); }
  if (c === "/__teste/estado") return json(res, 200, { chamadas: E.chamadas, registros: E.portal_registros, pedidos: E.pedidos, reps: E.reps, enviados: E.enviados, tabelas: E.tabelas_preco, itens: E.tabela_preco_itens, materiais: E.materiais, leads: E.parceiros_leads, usuarios: Object.keys(E.usuarios).map((k) => ({ email: k, temSenha: !!E.usuarios[k].senha, fatores: E.usuarios[k].fatores })) });
  E.chamadas.push(req.method + " " + c + (u.search && c.indexOf("/auth/") === 0 ? u.search : ""));
  if (!req.headers.apikey && c.indexOf("/storage/v1/object/sign/") !== 0) return json(res, 401, { message: "No API key found in request" });

  // Auth
  if (c === "/auth/v1/token") {
    const tipo = u.searchParams.get("grant_type");
    if (tipo === "password") { const us = E.usuarios[(corpo.json || {}).email]; if (!us || !us.senha || us.senha !== corpo.json.password) return erroAuth(res, 400, "invalid_credentials"); return json(res, 200, novaSessao(corpo.json.email, "aal1")); }
    if (tipo === "refresh_token") { const par = Object.entries(E.sessoes).find(([, s]) => s.viva && s.refresh === (corpo.json || {}).refresh_token); if (!par) return erroAuth(res, 400, "refresh_token_not_found"); return json(res, 200, novaSessao(par[1].email, par[1].aal, par[0])); }
    return erroAuth(res, 400, "validation_failed");
  }
  if (c === "/auth/v1/recover") { E.enviados.push("recover:" + (corpo.json || {}).email + ":" + (u.searchParams.get("redirect_to") || "")); return json(res, 200, {}); }
  if (c === "/auth/v1/verify") { if ((corpo.json || {}).token_hash === "hash-valido") { E.reps.find((r) => r.id === "r-novo").confirmado = true; return json(res, 200, novaSessao("novo@teste.dev", "aal1")); } return erroAuth(res, 403, "otp_expired"); }
  if (c.indexOf("/auth/v1/") === 0) {
    const q = quem(req); if (!q) return erroAuth(res, 403, "bad_jwt");
    if (c === "/auth/v1/user" && req.method === "GET") return json(res, 200, usuarioPublico(q.email));
    if (c === "/auth/v1/user" && req.method === "PUT") {
      if (q.temFator && q.aal !== "aal2") return erroAuth(res, 401, "insufficient_aal");
      if ((corpo.json.password || "").length < 12) return erroAuth(res, 422, "weak_password");
      if (corpo.json.password === q.usuario.senha) return erroAuth(res, 422, "same_password");
      q.usuario.senha = corpo.json.password; return json(res, 200, usuarioPublico(q.email));
    }
    if (c === "/auth/v1/logout") { const esc = u.searchParams.get("scope") || "global"; Object.entries(E.sessoes).forEach(([sid, s]) => { if (s.email !== q.email) return; if (esc === "global" || (esc === "local" && sid === q.sid) || (esc === "others" && sid !== q.sid)) s.viva = false; }); res.writeHead(204, CORS); res.end(); return; }
    if (c === "/auth/v1/factors" && req.method === "POST") { const f = { id: "f-" + id().slice(0, 8), status: "unverified", factor_type: "totp" }; q.usuario.fatores.push(f); return json(res, 200, { id: f.id, type: "totp", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><rect x="2" y="2" width="3" height="3"/></svg>', secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" } }); }
    const mf = /^\/auth\/v1\/factors\/([^/]+)(\/challenge|\/verify)?$/.exec(c);
    if (mf) {
      const f = q.usuario.fatores.find((x) => x.id === mf[1]); if (!f) return erroAuth(res, 404, "mfa_factor_not_found");
      if (mf[2] === "/challenge") return json(res, 200, { id: "desafio-1", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
      if (mf[2] === "/verify") { if ((corpo.json || {}).code !== "123456") return erroAuth(res, 422, "mfa_verification_failed"); f.status = "verified"; return json(res, 200, novaSessao(q.email, "aal2", q.sid)); }
      if (req.method === "DELETE") { q.usuario.fatores = q.usuario.fatores.filter((x) => x.id !== f.id); return json(res, 200, { id: f.id }); }
    }
    return erroAuth(res, 404, "not_found");
  }

  // Arquivos
  if (c.indexOf("/storage/v1/object/sign/") === 0 && req.method === "GET") { res.writeHead(200, Object.assign({ "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="' + (u.searchParams.get("download") || "arquivo") + '"' }, CORS)); res.end("%PDF-teste"); return; }
  const q = quem(req);
  if (c.indexOf("/storage/v1/") === 0) {
    if (!q) return json(res, 400, { statusCode: "403", error: "Unauthorized", message: "jwt expired" });
    if (c.indexOf("/storage/v1/object/sign/") === 0) {
      const partes = c.slice("/storage/v1/object/sign/".length).split("/"), deposito = partes.shift(), nome = decodeURIComponent(partes.join("/"));
      const pode = deposito === "curriculos" ? q.admin : q.admin || E.tabelas_preco.some((t) => t.arquivo_path === nome && veTabela(t, q)) || E.materiais.some((m) => m.arquivo_path === nome && m.publicado && q.liberado);
      if (!pode) return json(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
      return json(res, 200, { signedURL: "/object/sign/" + deposito + "/" + nome + "?token=assinatura-de-teste" });
    }
    if (req.method === "POST") { if (!q.admin) return json(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }); E.enviados.push("arquivo:" + c.slice("/storage/v1/object/".length) + ":" + corpo.bytes); return json(res, 200, { Key: c.slice("/storage/v1/object/".length) }); }
    if (req.method === "DELETE") { if (!q.admin) return json(res, 400, { statusCode: "403" }); E.enviados.push("removido:" + JSON.stringify((corpo.json || {}).prefixes)); return json(res, 200, []); }
  }
  if (c === "/functions/v1/portal-convite") { if (!q || !q.admin) return json(res, 403, { erro: "Acesso restrito à gestão da DULAR." }); const r = E.reps.find((x) => x.id === (corpo.json || {}).id); if (!r) return json(res, 400, { erro: "Cadastro inválido." }); if (r.confirmado) return json(res, 400, { erro: "Esta pessoa já ativou a conta." }); r.user_id = r.user_id || "u-" + id().slice(0, 6); r.convidado_em = new Date().toISOString(); E.enviados.push("convite:" + r.email); return json(res, 200, { ok: true }); }

  // Banco
  if (c.indexOf("/rest/v1/") === 0) {
    if (!q) return json(res, 401, { code: "PGRST301", message: "JWT expired", details: null, hint: null });
    const nome = c.slice("/rest/v1/".length);
    if (nome.indexOf("rpc/") === 0) {
      const f = RPC[nome.slice(4)]; if (!f) return json(res, 404, { code: "PGRST202", message: "function not found" });
      try { return json(res, 200, f(q, corpo.json || {})); } catch (e) { return e === 403 ? negado(res) : erroBanco(res, String(e)); }
    }
    const tabela = nome === "tabela_preco_regioes" ? null : E[nome];
    if (nome === "tabela_preco_regioes") {
      if (!q.admin) return negado(res);
      if (req.method === "DELETE") { const t = E.tabelas_preco.find((x) => x.id === (u.searchParams.get("tabela_id") || "").slice(3)); if (t) t.regioes = []; res.writeHead(204, CORS); res.end(); return; }
      if (req.method === "POST") { (corpo.json || []).forEach((l) => { const t = E.tabelas_preco.find((x) => x.id === l.tabela_id); if (t && !t.regioes.includes(l.regiao_id)) t.regioes.push(l.regiao_id); }); res.writeHead(201, CORS); res.end(); return; }
    }
    if (!tabela || !VER[nome]) return json(res, 404, { code: "42P01", message: "relation does not exist" });
    if (req.method === "GET") return json(res, 200, filtrar(tabela.filter((l) => VER[nome](l, q)), u.searchParams).map((l) => (ENFEITE[nome] ? ENFEITE[nome](l) : l)));
    if (!q.admin) return negado(res);
    if (req.method === "POST") { const novas = [].concat(corpo.json).map((l) => Object.assign({ id: id(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), regioes: [] }, l)); tabela.push(...novas); return json(res, 201, novas); }
    const alvo = (u.searchParams.get("id") || "").slice(3), linha = tabela.find((l) => l.id === alvo);
    if (req.method === "PATCH") { if (linha) Object.assign(linha, corpo.json, { updated_at: new Date().toISOString() }); return json(res, 200, linha ? [linha] : []); }
    if (req.method === "DELETE") { E[nome] = tabela.filter((l) => l.id !== alvo); res.writeHead(204, CORS); res.end(); return; }
  }
  json(res, 404, { message: "rota não imitada: " + c });
}).listen(8799, "127.0.0.1", () => console.log("mock pronto: site em http://127.0.0.1:8770, Supabase de teste em http://127.0.0.1:8799"));
