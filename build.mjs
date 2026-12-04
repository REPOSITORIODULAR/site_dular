// Gerador do site DULAR. Sem dependências: `node build.mjs` cria a pasta dist/.
// Os produtos vêm do Supabase (só os publicados); se a rede falhar, usa data/produtos.json.
import { mkdir, writeFile, readFile, cp, rm } from "node:fs/promises";
import path from "node:path";

const SITE_URL = (process.env.SITE_URL || "https://www.dularlimpeza.com.br").replace(/\/$/, "");
const SUPABASE_URL = process.env.SUPABASE_URL || "https://iamtbvyerhnkvgitqwqh.supabase.co";
// Chave publicável: feita para ficar no navegador. O acesso é limitado pelas regras do banco.
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_0pXl9dWwJWsyRvvqQa1mIQ_DzBRpwnz";
const OUT = "dist";

const CATEGORIAS = {
  "Desinfetante para uso geral": "Cloro e desinfecção",
  "Desinfetante de uso geral": "Cloro e desinfecção",
  "Lava roupas": "Roupas",
  "Amaciante de roupas": "Roupas",
  "Limpador para alumínio": "Cozinha",
  "Detergente para lavagem manual de utensílios": "Cozinha",
  "Limpador de uso geral": "Limpeza geral",
  "Desincrustante ácido para uso geral": "Limpeza pesada",
  "Saco de lixo": "Descartáveis",
};
const DESTAQUES = ["agua-sanitaria", "limpa-aluminio", "lava-roupas-liquido", "amaciante-de-roupas", "desinfetante"];
const UFS = ["MG", "ES", "AC", "AL", "AP", "AM", "BA", "CE", "DF", "GO", "MA", "MT", "MS", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

const e = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

async function carregarProdutos() {
  const local = JSON.parse(await readFile("data/produtos.json", "utf8"));
  try {
    const sel = "slug,nome,categoria,versoes,embalagens,anvisa_numero,anvisa_tipo,indicacoes,precaucoes,ordem,documentos(tipo,codigo)";
    const r = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=${sel}&order=ordem`, {
      headers: { apikey: SUPABASE_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const linhas = await r.json();
    if (!Array.isArray(linhas) || !linhas.length) throw new Error("sem produtos");
    console.log(`Produtos lidos do Supabase: ${linhas.length}`);
    return linhas.map((p) => {
      const antigo = local.find((x) => x.slug === p.slug) || {};
      const fds = (p.documentos || []).find((d) => d.tipo === "FDS");
      return {
        slug: p.slug, nome: p.nome, tipo: p.categoria || "", cat: CATEGORIAS[p.categoria] || "Outros",
        versoes: p.versoes || [], emb: p.embalagens || [], anvisa: p.anvisa_numero || "", reg: p.anvisa_tipo || "",
        fds: fds ? fds.codigo : antigo.fds || "", ficha: Boolean(antigo.ficha), ind: p.indicacoes || "", prec: p.precaucoes || "",
      };
    });
  } catch (err) {
    console.log(`Supabase indisponível (${err.message}); usando data/produtos.json`);
    return local;
  }
}

function pagina({ caminho, titulo, descricao, corpo, nav = "", schema = null }) {
  const url = SITE_URL + caminho;
  const item = (href, rotulo, chave, cls = "") =>
    `<a href="${href}"${cls ? ` class="${cls}"` : ""}${nav === chave ? ' aria-current="page"' : ""}>${rotulo}</a>`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(titulo)}</title>
<meta name="description" content="${e(descricao)}">
<link rel="canonical" href="${e(url)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="DULAR Produtos de Limpeza">
<meta property="og:title" content="${e(titulo)}">
<meta property="og:description" content="${e(descricao)}">
<meta property="og:url" content="${e(url)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500&family=Poppins:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css">
${schema ? `<script type="application/ld+json">${json(schema)}</script>` : ""}
</head>
<body>
<header class="topo">
  <div class="wrap">
    <a class="marca" href="/" aria-label="DULAR, início"><b>DULAR</b><span>PRODUTOS DE LIMPEZA</span></a>
    <nav class="menu" aria-label="Principal">
      ${item("/produtos/", "Produtos", "produtos")}
      ${item("/biblioteca-tecnica/", "Biblioteca técnica", "biblioteca")}
      ${item("/sobre/", "Sobre", "sobre")}
      ${item("/contato/", "Contato e SAC", "contato")}
      ${item("/seja-distribuidor/", "Seja distribuidor", "parceiro")}
      ${item("/representante/", "Área do representante", "representante", "rep")}
    </nav>
  </div>
  <div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>
</header>
<main>
${corpo}
</main>
<footer>
  <div class="wrap">
    <div><b>DULAR Produtos de Limpeza</b>LS Produtos de Limpeza Ltda<br>CNPJ 34.807.607/0001-08<br>Ribeirão das Neves, MG</div>
    <div><b>Atendimento</b>SAC (31) 3627-8199 e 3627-7958<br>sac@dularlimpeza.com.br<br>Instagram @dularlimpeza</div>
    <div><b>Institucional</b><a href="/sobre/">Sobre a DULAR</a><br><a href="/seja-distribuidor/">Seja distribuidor</a><br><a href="/privacidade/">Privacidade e cookies</a></div>
  </div>
</footer>
<div class="cookies" id="cookies" role="dialog" aria-label="Aviso de cookies" hidden>
  <span>Usamos cookies essenciais para o site funcionar. Com a sua permissão, usamos também cookies de medição para entender o que melhorar. <a href="/privacidade/">Saiba mais</a>.</span>
  <div class="acoes">
    <button class="btn azul" type="button" data-cookie="todos">Aceitar todos</button>
    <button class="btn linha" type="button" data-cookie="essenciais">Só os essenciais</button>
  </div>
</div>
<script>window.DULAR=${json({ url: SUPABASE_URL, chave: SUPABASE_KEY })};</script>
<script src="/assets/site.js" defer></script>
</body>
</html>
`;
}

const resumo = (p) => [p.versoes.join(", "), p.emb.join(" e ")].filter(Boolean).join(" · ") || "Embalagens a confirmar";
const card = (p) => `<a class="card" href="/produtos/${e(p.slug)}/" data-cat="${e(p.cat)}" data-busca="${e((p.nome + " " + p.tipo + " " + p.versoes.join(" ")).toLowerCase())}">
  <div class="foto">${e(p.nome)}</div>
  <div class="corpo"><span class="cat">${e(p.cat)}</span><h3>${e(p.nome)}</h3><span class="emb">${e(resumo(p))}</span></div>
</a>`;
const dl = (linhas) => `<dl>${linhas.map(([a, b]) => `<dt>${e(a)}</dt><dd>${e(b)}</dd>`).join("")}</dl>`;
const campo = (id, rotulo, { tipo = "text", nome = id, obrigatorio = false, inteiro = false, opcoes = null, max = 160 } = {}) => {
  const req = obrigatorio ? " required" : "";
  let controle;
  if (opcoes) controle = `<select id="${id}" name="${nome}"${req}>${obrigatorio ? "" : '<option value="">Selecione</option>'}${opcoes.map((o) => `<option>${e(o)}</option>`).join("")}</select>`;
  else if (tipo === "area") controle = `<textarea id="${id}" name="${nome}" maxlength="${max}"${req}></textarea>`;
  else controle = `<input id="${id}" name="${nome}" type="${tipo}" maxlength="${max}" autocomplete="off"${req}>`;
  return `<div class="campo${inteiro ? " inteiro" : ""}"><label for="${id}">${e(rotulo)}${obrigatorio ? "" : " (opcional)"}</label>${controle}</div>`;
};
const formulario = (tabela, campos, botao) => `<form class="ficha" data-tabela="${tabela}" novalidate>
  <div class="campos">${campos.join("")}</div>
  <div class="pote" aria-hidden="true"><label for="${tabela}-site">Não preencha</label><input id="${tabela}-site" name="site" tabindex="-1" autocomplete="off"></div>
  <label style="font-weight:300;font-size:14.5px;display:flex;gap:10px;align-items:flex-start"><input type="checkbox" name="consentimento" required style="width:auto;margin-top:4px"> <span>Concordo com o uso dos meus dados para o retorno deste contato, conforme a <a href="/privacidade/">política de privacidade</a>.</span></label>
  <div><button class="btn azul" type="submit">${e(botao)}</button></div>
  <p class="status" role="status"></p>
</form>`;

function inicio(produtos) {
  const destaques = DESTAQUES.map((s) => produtos.find((p) => p.slug === s)).filter(Boolean);
  return `<section class="hero"><div class="wrap">
  <div>
    <p class="eyebrow">Desde 1988 · Ribeirão das Neves, MG</p>
    <h1>A casa bem cuidada tem uma marca.</h1>
    <p class="lead">A DULAR fabrica, armazena e entrega produtos de limpeza com estrutura própria para o varejo e os lares de Minas Gerais e do Espírito Santo.</p>
    <div class="acoes"><a class="btn sol" href="/seja-distribuidor/">Quero ser distribuidor</a><a class="btn claro" href="/produtos/">Ver os produtos</a></div>
  </div>
  <div class="perfil">
    <div class="seletor" role="group" aria-label="Escolha o seu perfil">
      <button type="button" data-perfil="negocio" aria-pressed="true">Para o seu negócio</button>
      <button type="button" data-perfil="casa" aria-pressed="false">Para sua casa</button>
    </div>
    <div data-painel="negocio">
      <ul><li>Fábrica, centro de distribuição e frota próprios</li><li>Atendimento em Minas Gerais e no Espírito Santo</li><li>Ficha de segurança e situação na Anvisa de cada produto</li><li>Representante comercial na sua região</li></ul>
      <div style="margin-top:14px"><a class="btn sol" href="/seja-distribuidor/">Quero ser distribuidor</a></div>
    </div>
    <div data-painel="casa" hidden>
      <ul><li>Fragrâncias para roupa e para a casa</li><li>Produtos para cozinha, banheiro, pisos e lavanderia</li><li>Modo de uso e cuidados de cada produto</li><li>SAC para dúvidas e reclamações</li></ul>
      <div style="margin-top:14px"><a class="btn sol" href="/produtos/">Ver os produtos</a></div>
    </div>
  </div>
</div></section>
<section class="provas"><div class="wrap">
  <div class="prova"><b>Desde 1988</b><span>Mais de 35 anos de fabricação em Minas</span></div>
  <div class="prova"><b>Estrutura própria</b><span>Fábrica, centro de distribuição e frota</span></div>
  <div class="prova"><b>MG e ES</b><span>Dois estados atendidos</span></div>
  <div class="prova"><b>Documentação aberta</b><span>Ficha de segurança de cada produto</span></div>
</div></section>
<section><div class="wrap">
  <div class="cab"><div><h2>Os mais pedidos</h2><p>Os cinco produtos que mais saem da fábrica.</p></div><a class="btn linha" href="/produtos/">Ver o catálogo completo</a></div>
  <div class="grade" style="grid-template-columns:repeat(auto-fill,minmax(190px,1fr))">${destaques.map(card).join("")}</div>
</div></section>
<section class="faixa-b2b"><div class="wrap">
  <div><p class="eyebrow">Distribuidores, atacado e atacarejo</p><h2>Pedido mínimo, tabela e prazo de entrega, direto com o comercial.</h2><p>Conte de onde você é e o tipo do seu negócio. O time comercial responde com as condições da sua região.</p></div>
  <div class="acoes"><a class="btn sol" href="/seja-distribuidor/">Falar com o comercial</a><a class="btn claro" href="/biblioteca-tecnica/">Ver documentos técnicos</a></div>
</div></section>`;
}

function listaProdutos(produtos) {
  const cats = ["Todos", ...new Set(produtos.map((p) => p.cat))];
  return `<section><div class="wrap">
  <div class="cab"><div><h1>Produtos</h1><p>Linha DULAR para casa, comércio e uso profissional. Cada produto traz embalagens, indicações de uso e documentos técnicos.</p></div></div>
  <div class="filtros" id="filtros">
    ${cats.map((c, i) => `<button type="button" class="chip" data-filtro="${e(c)}" aria-pressed="${i === 0}">${e(c)}</button>`).join("")}
    <input type="search" class="busca" id="busca-produto" placeholder="Buscar produto" aria-label="Buscar produto">
  </div>
  <div class="grade" id="grade-produtos">${produtos.map(card).join("")}</div>
  <p id="sem-produto" hidden>Nenhum produto encontrado. Tente outro termo ou limpe o filtro.</p>
</div></section>`;
}

function produto(p) {
  const linhas = [["Categoria", p.tipo]];
  if (p.versoes.length) linhas.push(["Versões", p.versoes.join(", ")]);
  linhas.push(["Embalagens", p.emb.length ? p.emb.join(" e ") : "Consulte o comercial"]);
  if (p.reg && p.anvisa) linhas.push([p.reg + " na Anvisa", p.anvisa]);
  const docs = [];
  if (p.fds) docs.push(`<div class="doc"><span>Ficha com Dados de Segurança (${e(p.fds)})</span><a class="tag" href="/contato/">Solicitar PDF</a></div>`);
  if (p.ficha) docs.push(`<div class="doc"><span>Ficha técnica</span><a class="tag" href="/contato/">Solicitar PDF</a></div>`);
  return `<section><div class="wrap">
  <p class="migalha"><a href="/produtos/">Produtos</a> / ${e(p.nome)}</p>
  <div class="duas" style="margin-top:18px">
    <div><div class="foto" style="border-radius:16px;font-size:28px">${e(p.nome)}</div></div>
    <div style="display:flex;flex-direction:column;gap:18px">
      <div><p class="eyebrow" style="color:var(--vermelho)">${e(p.cat)}</p><h1>${e(p.nome)}</h1></div>
      ${p.ind ? `<p>${e(p.ind)}</p>` : ""}
      <div class="ficha">${dl(linhas)}</div>
      ${p.prec ? `<p class="nota">${e(p.prec)}</p>` : ""}
      ${docs.length ? `<div><h2 style="font-size:22px;margin-bottom:10px">Documentos</h2><div class="docs">${docs.join("")}</div></div>` : ""}
      <div class="acoes" style="margin-top:0"><a class="btn azul" href="/seja-distribuidor/">Pedir cotação</a><a class="btn linha" href="/contato/">Falar com o SAC</a></div>
    </div>
  </div>
</div></section>`;
}

function biblioteca(produtos) {
  const linhas = produtos.filter((p) => p.fds).map((p) => `<tr data-busca="${e((p.nome + " " + p.fds + " " + p.anvisa).toLowerCase())}">
    <td><a href="/produtos/${e(p.slug)}/">${e(p.nome)}</a></td><td>${e(p.fds)}</td><td>${p.ficha ? "Disponível" : "Sob consulta"}</td><td>${e(p.reg && p.anvisa ? p.reg + " " + p.anvisa : p.reg || "Sob consulta")}</td></tr>`);
  return `<section><div class="wrap">
  <div class="cab"><div><h1>Biblioteca técnica</h1><p>Fichas com Dados de Segurança (FDS), fichas técnicas e situação na Anvisa de cada produto, para compradores, fiscais e processos de licitação.</p></div>
  <input type="search" class="busca" id="busca-doc" placeholder="Buscar por produto ou código" aria-label="Buscar documento"></div>
  <div class="tabela"><table><thead><tr><th>Produto</th><th>FDS</th><th>Ficha técnica</th><th>Anvisa</th></tr></thead><tbody id="linhas-doc">${linhas.join("")}</tbody></table></div>
  <p class="nota" style="margin-top:16px">Precisa de um documento em PDF? <a href="/contato/">Peça pelo formulário de contato</a> e informe o produto.</p>
</div></section>`;
}

const sobre = () => `<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <p class="eyebrow" style="color:var(--vermelho)">Sobre a DULAR</p>
    <h1>Desde 1988 na casa dos mineiros.</h1>
    <p>A DULAR nasceu em 1988, em Minas Gerais, e há mais de três décadas fabrica produtos de limpeza para as famílias e para o varejo da região.</p>
    <p>A empresa produz, armazena e entrega com estrutura própria: fábrica, centro de distribuição e frota, em Ribeirão das Neves.</p>
  </div>
  <div class="ficha"><h2 style="font-size:22px">A empresa em resumo</h2>${dl([["Fundação", "1988"], ["Sede", "Ribeirão das Neves, MG"], ["Atendimento", "Minas Gerais e Espírito Santo"], ["Estrutura", "Fábrica, centro de distribuição e frota próprios"], ["Razão social", "LS Produtos de Limpeza Ltda"]])}</div>
</div></div></section>`;

const contato = (produtos) => `<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <h1>Contato e SAC</h1>
    <p>Escolha o motivo e o formulário mostra só o que é preciso. Para reclamação ou dúvida de produto, tenha a embalagem em mãos: o lote e a validade ficam impressos nela.</p>
    <div class="ficha">${dl([["SAC", "(31) 3627-8199 e 3627-7958"], ["E-mail", "sac@dularlimpeza.com.br"], ["Instagram", "@dularlimpeza"]])}</div>
  </div>
  ${formulario("contatos", [
    campo("c-motivo", "Motivo do contato", { nome: "motivo", obrigatorio: true, opcoes: ["Comprar para minha casa", "Mercado ou varejo", "Distribuidor ou licitação", "SAC", "Trabalhe conosco", "Outro"] }),
    campo("c-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120 }),
    campo("c-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30 }),
    campo("c-email", "E-mail", { nome: "email", tipo: "email" }),
    campo("c-cidade", "Cidade", { nome: "cidade", max: 120 }),
    campo("c-uf", "Estado", { nome: "uf", opcoes: UFS }),
    `<div class="campos campo inteiro" id="campos-sac" hidden>${campo("c-produto", "Produto", { nome: "produto", opcoes: produtos.map((p) => p.nome) })}${campo("c-lote", "Número do lote", { nome: "lote", max: 60 })}${campo("c-validade", "Data de validade", { nome: "validade", max: 20 })}</div>`,
    campo("c-msg", "Mensagem", { nome: "mensagem", tipo: "area", inteiro: true, max: 3000 }),
  ], "Enviar mensagem")}
</div></div></section>`;

const parceiro = () => `<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <p class="eyebrow" style="color:var(--vermelho)">Distribuidores, atacado e atacarejo</p>
    <h1>Leve a DULAR para a sua região.</h1>
    <p>Indústria mineira desde 1988, com fábrica, centro de distribuição e frota próprios. Preencha os dados e o comercial retorna com pedido mínimo, tabela e prazo de entrega para a sua cidade.</p>
    <div class="ficha"><h2 style="font-size:22px">O que você recebe</h2><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px"><li>Condições comerciais da sua região</li><li>Linha completa, da água sanitária ao amaciante</li><li>Documentação técnica de cada produto</li><li>Acompanhamento de um representante</li></ul></div>
  </div>
  ${formulario("parceiros_leads", [
    campo("d-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120 }),
    campo("d-empresa", "Empresa", { nome: "empresa", obrigatorio: true }),
    campo("d-cnpj", "CNPJ", { nome: "cnpj", max: 20 }),
    campo("d-perfil", "Perfil do negócio", { nome: "perfil", obrigatorio: true, opcoes: ["Distribuidor", "Atacadista", "Atacarejo", "Rede de supermercados", "Mercado ou loja", "Representante comercial"] }),
    campo("d-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120 }),
    campo("d-uf", "Estado", { nome: "uf", obrigatorio: true, opcoes: UFS }),
    campo("d-tel", "WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30 }),
    campo("d-email", "E-mail", { nome: "email", tipo: "email" }),
    campo("d-msg", "Volume mensal estimado ou observações", { nome: "mensagem", tipo: "area", inteiro: true, max: 2000 }),
  ], "Quero receber as condições")}
</div></div></section>`;

const simples = (titulo, paragrafos) => `<section><div class="wrap"><div style="max-width:70ch;display:flex;flex-direction:column;gap:16px"><h1>${e(titulo)}</h1>${paragrafos.map((p) => `<p>${p}</p>`).join("")}</div></div></section>`;

async function escrever(caminho, html) {
  const arq = path.join(OUT, caminho, caminho.endsWith(".html") || caminho.endsWith(".xml") || caminho.endsWith(".txt") ? "" : "index.html");
  await mkdir(path.dirname(arq), { recursive: true });
  await writeFile(arq, html);
}

const produtos = await carregarProdutos();
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("assets", path.join(OUT, "assets"), { recursive: true });

const organizacao = {
  "@context": "https://schema.org", "@type": "Organization", name: "DULAR Produtos de Limpeza", legalName: "LS Produtos de Limpeza Ltda",
  url: SITE_URL, foundingDate: "1988", email: "sac@dularlimpeza.com.br", telephone: "+55-31-3627-8199",
  address: { "@type": "PostalAddress", addressLocality: "Ribeirão das Neves", addressRegion: "MG", addressCountry: "BR" },
};
const paginas = [
  ["/", { titulo: "DULAR Produtos de Limpeza | Indústria mineira desde 1988", descricao: "Fábrica, centro de distribuição e frota próprios em Ribeirão das Neves. Produtos de limpeza para o varejo e os lares de Minas Gerais e do Espírito Santo.", corpo: inicio(produtos), schema: organizacao }],
  ["/produtos/", { titulo: "Produtos | DULAR Produtos de Limpeza", descricao: "Catálogo DULAR: água sanitária, desinfetante, amaciante, lava roupas, detergente, limpa alumínio e mais, com embalagens e documentos técnicos.", corpo: listaProdutos(produtos), nav: "produtos" }],
  ["/biblioteca-tecnica/", { titulo: "Biblioteca técnica | DULAR", descricao: "Fichas com Dados de Segurança (FDS), fichas técnicas e situação na Anvisa dos produtos DULAR.", corpo: biblioteca(produtos), nav: "biblioteca" }],
  ["/sobre/", { titulo: "Sobre a DULAR | Desde 1988", descricao: "A DULAR fabrica produtos de limpeza em Minas Gerais desde 1988, com fábrica, centro de distribuição e frota próprios.", corpo: sobre(), nav: "sobre" }],
  ["/contato/", { titulo: "Contato e SAC | DULAR", descricao: "Fale com a DULAR: SAC, comercial, varejo e distribuidores. Telefones (31) 3627-8199 e 3627-7958.", corpo: contato(produtos), nav: "contato" }],
  ["/seja-distribuidor/", { titulo: "Seja distribuidor DULAR | Atacado e atacarejo em MG e ES", descricao: "Receba pedido mínimo, tabela e prazo de entrega da DULAR para a sua região. Indústria mineira com fábrica e frota próprias.", corpo: parceiro(), nav: "parceiro" }],
  ["/representante/", { titulo: "Área do representante | DULAR", descricao: "Portal do representante comercial DULAR.", corpo: simples("Área do representante", ["O portal do representante, com tabelas de preço, materiais de campanha e documentos de licitação, está em preparação.", 'Enquanto isso, fale com o comercial pelo <a href="/contato/">formulário de contato</a>.']), nav: "representante" }],
  ["/privacidade/", { titulo: "Privacidade e cookies | DULAR", descricao: "Como a DULAR trata os dados enviados pelo site e como o site usa cookies.", corpo: simples("Privacidade e cookies", ["Os dados enviados pelos formulários deste site são usados apenas para responder ao seu contato.", "O site usa cookies essenciais para funcionar. Cookies de medição só são ativados com a sua permissão, dada no aviso de cookies.", 'Para pedir acesso, correção ou exclusão dos seus dados, escreva para sac@dularlimpeza.com.br.', "O texto completo da política de privacidade será publicado nesta página após a revisão jurídica da DULAR."]) }],
];
for (const p of produtos) {
  paginas.push([`/produtos/${p.slug}/`, {
    titulo: `${p.nome} | DULAR Produtos de Limpeza`,
    descricao: p.ind || `${p.nome} DULAR: ${p.tipo}. ${resumo(p)}.`,
    corpo: produto(p), nav: "produtos",
    schema: { "@context": "https://schema.org", "@type": "Product", name: `${p.nome} DULAR`, category: p.tipo, brand: { "@type": "Brand", name: "DULAR" }, ...(p.ind ? { description: p.ind } : {}), url: `${SITE_URL}/produtos/${p.slug}/` },
  }]);
}
for (const [caminho, dados] of paginas) await escrever(caminho, pagina({ caminho, ...dados }));
await escrever("404.html", pagina({ caminho: "/404.html", titulo: "Página não encontrada | DULAR", descricao: "Página não encontrada.", corpo: simples("Página não encontrada", ['O endereço pode ter mudado. Volte ao <a href="/">início</a> ou veja os <a href="/produtos/">produtos</a>.']) }));
await escrever("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginas.filter(([c]) => c !== "/representante/").map(([c]) => `  <url><loc>${e(SITE_URL + c)}</loc></url>`).join("\n")}\n</urlset>\n`);
await escrever("robots.txt", `User-agent: *\nAllow: /\nDisallow: /representante/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Site gerado em ${OUT}/ com ${paginas.length + 1} páginas.`);
