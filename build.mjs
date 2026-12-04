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
    const sel = "slug,nome,categoria,versoes,embalagens,anvisa_numero,anvisa_tipo,descricao,indicacoes,modo_uso,precaucoes,ordem,documentos(tipo,codigo)";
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
        fds: fds ? fds.codigo : antigo.fds || "", ficha: Boolean(antigo.ficha),
        // Textos revisados ficam em data/produtos.json; o banco entra quando o arquivo não tem o texto.
        desc: antigo.desc || p.descricao || "", ind: antigo.ind || p.indicacoes || "",
        uso: antigo.uso || p.modo_uso || "", prec: antigo.prec || p.precaucoes || "",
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
    <a class="marca" href="/" aria-label="DULAR, início"><img src="/assets/logo.svg" alt="DULAR Produtos de Limpeza" width="124" height="72"></a>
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
    <div><b>DULAR Produtos de Limpeza</b>LS Produtos de Limpeza Ltda<br>CNPJ 34.807.607/0001-08<br>Rodovia BR-040, km 505 ao 509, Vale das Acácias<br>Ribeirão das Neves, MG · CEP 33.830-123</div>
    <div><b>Atendimento</b>SAC (31) 3627-8199 e 3627-7958<br>sac@dularlimpeza.com.br<br>Instagram @dularlimpeza</div>
    <div><b>Institucional</b><a href="/sobre/">Sobre a DULAR</a><br><a href="/seja-distribuidor/">Seja distribuidor</a><br><a href="/privacidade/">Privacidade e cookies</a><br><a href="/termos/">Termos de uso</a></div>
  </div>
</footer>
<div class="cookies" id="cookies" role="dialog" aria-label="Aviso de cookies" hidden>
  <span><b style="font-weight:500">Sua privacidade importa.</b> Usamos recursos essenciais para o site funcionar e, com o seu consentimento, cookies de análise para medir as visitas e melhorar a sua experiência. Saiba mais na <a href="/privacidade/">política de privacidade</a>.</span>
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
  <div class="corpo"><span class="cat">${e(p.cat)}</span><h3>${e(p.nome)}</h3>${p.desc ? `<span class="desc">${e(p.desc)}</span>` : ""}<span class="emb">${e(resumo(p))}</span></div>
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
<section style="background:var(--branco)"><div class="wrap">
  <div class="cab"><div><h2>Por que o varejo compra da DULAR</h2><p>Uma indústria mineira que cuida de todas as etapas, da fabricação à entrega.</p></div></div>
  <div class="tres">
    <div class="motivo"><h3>Da fábrica à sua loja</h3><p>Fábrica, centro de distribuição e frota são próprios. Quem produz é quem entrega.</p></div>
    <div class="motivo"><h3>Entrega em Minas e no Espírito Santo</h3><p>A logística própria acompanha o ritmo das vendas da sua loja nos dois estados.</p></div>
    <div class="motivo"><h3>Documentação em dia</h3><p>Cada produto tem ficha de segurança, e os saneantes são regularizados na Anvisa. Tudo fica disponível para consulta.</p></div>
  </div>
</div></section>
<section class="casa"><div class="wrap"><div class="duas" style="align-items:center">
  <div style="display:flex;flex-direction:column;gap:14px">
    <p class="eyebrow" style="color:var(--vermelho)">Para sua casa</p>
    <h2>Fragrâncias para a roupa e para a casa.</h2>
    <p>Amaciantes em Azul Intenso, Carinho, Encanto e Tradicional. Desinfetantes em Lavanda, Capim-limão, Eucalipto e Floral. Escolha a que combina com a sua casa.</p>
    <div class="acoes" style="margin-top:6px"><a class="btn azul" href="/produtos/amaciante-de-roupas/">Ver amaciantes</a><a class="btn linha" href="/produtos/desinfetante/">Ver desinfetantes</a></div>
  </div>
  <div class="ficha"><h3>Uso seguro em casa</h3><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px"><li>Leia o rótulo antes de usar e siga a medida indicada.</li><li>Nunca misture produtos de limpeza.</li><li>Mantenha os produtos fora do alcance de crianças e animais.</li><li>Guarde sempre na embalagem original.</li></ul></div>
</div></div></section>
<section><div class="wrap">
  <div class="cab"><div><h2>Como começar a comprar</h2><p>Três passos para a DULAR chegar à sua loja ou distribuidora.</p></div></div>
  <ol class="passos">
    <li><b>Conte sobre o seu negócio</b>Informe cidade, tipo de negócio e volume estimado no formulário.</li>
    <li><b>Receba as condições</b>O comercial retorna com pedido mínimo, tabela e prazo de entrega da sua região.</li>
    <li><b>Faça o primeiro pedido</b>Um representante acompanha o pedido e as reposições seguintes.</li>
  </ol>
</div></section>
<section class="faixa-b2b"><div class="wrap">
  <div><p class="eyebrow">Distribuidores, atacado e atacarejo</p><h2>Pedido mínimo, tabela e prazo de entrega, direto com o comercial.</h2><p>Conte de onde você é e o tipo do seu negócio. O time comercial responde com as condições da sua região.</p></div>
  <div class="acoes"><a class="btn sol" href="/seja-distribuidor/">Falar com o comercial</a><a class="btn claro" href="/biblioteca-tecnica/">Ver documentos técnicos</a></div>
</div></section>
<section><div class="wrap">
  <div class="cab"><div><h2>Perguntas frequentes</h2></div></div>
  <div class="faq"><details><summary>Onde encontro os produtos DULAR?</summary><p>Em supermercados, atacarejos e lojas de Minas Gerais e do Espírito Santo. Se não encontrar na sua cidade, fale com o SAC.</p></details><details><summary>Qual é o pedido mínimo para revender?</summary><p>Varia conforme a região e o tipo de negócio. Preencha o formulário de distribuidor e o comercial informa as condições da sua cidade.</p></details><details><summary>A DULAR entrega na minha cidade?</summary><p>A DULAR atende Minas Gerais e Espírito Santo com frota própria. Informe a sua cidade no formulário para confirmar a rota de entrega.</p></details><details><summary>Onde encontro a ficha de segurança de um produto?</summary><p>Na biblioteca técnica, com o código da FDS e a situação na Anvisa de cada produto.</p></details><details><summary>Como registro uma dúvida ou reclamação sobre um produto?</summary><p>Pelo formulário de contato, no motivo SAC. Tenha a embalagem em mãos para informar o lote e a validade.</p></details></div>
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
      ${p.desc ? `<p class="lead-produto">${e(p.desc)}</p>` : ""}
      <div class="ficha">${dl(linhas)}</div>
      ${p.ind ? `<div class="bloco"><h2>Indicações</h2><p>${e(p.ind)}</p></div>` : ""}
      ${p.uso ? `<div class="bloco"><h2>Modo de uso</h2><p>${e(p.uso)}</p><p class="mini">Leia sempre as instruções do rótulo antes de usar.</p></div>` : ""}
      ${p.prec ? `<div class="bloco"><h2>Cuidados</h2><p class="nota">${e(p.prec)}</p></div>` : ""}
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
  <div class="texto">
    <p class="eyebrow" style="color:var(--vermelho)">Sobre a DULAR</p>
    <h1>Desde 1988 na casa dos mineiros.</h1>
    <p>A DULAR nasceu em 1988, em Minas Gerais. Desde então, fabrica produtos de limpeza para o dia a dia das famílias e do comércio da região.</p>
    <p>Hoje a empresa reúne fábrica, centro de distribuição e frota em Ribeirão das Neves, na Grande Belo Horizonte, e atende o varejo de Minas Gerais e do Espírito Santo.</p>
    <h2>O nosso símbolo</h2>
    <p>A casinha vermelha com o sol nascendo resume o que a marca promete: o cuidado com a casa, todos os dias, com produtos em que as pessoas confiam de geração em geração.</p>
    <h2>Missão</h2>
    <p>Fabricar e entregar produtos de limpeza de qualidade, a preço justo, para as casas e o comércio de Minas Gerais e do Espírito Santo.</p>
    <h2>Visão</h2>
    <p>Ser a marca mineira de limpeza mais lembrada e recomendada por quem cuida da casa e por quem abastece o varejo.</p>
    <h2>Qualidade e responsabilidade técnica</h2>
    <p>Todos os produtos têm Ficha com Dados de Segurança, e os saneantes são notificados ou registrados na Anvisa. A responsabilidade técnica é de químico registrado no CRQ-MG. Os documentos ficam na <a href="/biblioteca-tecnica/">biblioteca técnica</a>.</p>
  </div>
  <div style="display:flex;flex-direction:column;gap:18px">
    <div class="ficha"><h2 style="font-size:22px">A empresa em resumo</h2>${dl([["Fundação", "1988"], ["Sede", "Ribeirão das Neves, MG"], ["Atendimento", "Minas Gerais e Espírito Santo"], ["Estrutura", "Fábrica, centro de distribuição e frota próprios"], ["Razão social", "LS Produtos de Limpeza Ltda"]])}</div>
    <div class="ficha"><h2 style="font-size:22px">Nossos valores</h2><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px">
      <li><b style="font-weight:500">Tradição.</b> Mais de 35 anos de história e confiança construída.</li>
      <li><b style="font-weight:500">Cuidado com o lar.</b> A casa limpa como gesto de carinho com quem se ama.</li>
      <li><b style="font-weight:500">Proximidade.</b> Jeito mineiro: simples, próximo e de confiança.</li>
      <li><b style="font-weight:500">Qualidade comprovada.</b> Só afirmamos o que foi testado e documentado.</li>
      <li><b style="font-weight:500">Compromisso com a entrega.</b> Produzir bem e entregar no prazo combinado.</li>
    </ul></div>
  </div>
</div></div></section>`;

const contato = (produtos) => `<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <h1>Fale com a DULAR</h1>
    <p>Escolha o motivo do contato e preencha o formulário. A mensagem chega direto à equipe responsável.</p>
    <p>Para dúvida ou reclamação sobre um produto, tenha a embalagem em mãos: o lote e a validade ficam impressos nela e ajudam a equipe a responder mais rápido.</p>
    <p class="mini">Em caso de ingestão ou contato do produto com os olhos, siga as orientações do rótulo e procure atendimento médico levando a embalagem.</p>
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
</div></div></section>
<section style="background:var(--branco)"><div class="wrap">
  <div class="cab"><div><h2>Como funciona</h2></div></div>
  <ol class="passos">
    <li><b>Você envia os dados</b>Cidade, perfil do negócio e volume estimado bastam para começar.</li>
    <li><b>O comercial retorna</b>Com pedido mínimo, tabela de preços e prazo de entrega da sua região.</li>
    <li><b>O representante acompanha</b>Do primeiro pedido às reposições, com os materiais de cada campanha.</li>
  </ol>
</div></section>
<section><div class="wrap">
  <div class="cab"><div><h2>Dúvidas de quem revende</h2></div></div>
  <div class="faq"><details><summary>Qual é o pedido mínimo?</summary><p>Depende da região e do perfil do negócio. O comercial informa o valor ao responder o seu cadastro.</p></details><details><summary>Como recebo a tabela de preços?</summary><p>A tabela é enviada pelo comercial depois do cadastro, de acordo com a sua região e o seu volume.</p></details><details><summary>Qual é o prazo de entrega?</summary><p>O prazo varia conforme a rota. A DULAR entrega com frota própria em Minas Gerais e no Espírito Santo.</p></details><details><summary>Quais produtos posso revender?</summary><p>A linha completa: água sanitária, cloro, desinfetantes, lava roupas, amaciantes, detergente, limpa alumínio, limpadores e sacos de lixo.</p></details><details><summary>Vocês fornecem documentos para licitação?</summary><p>Sim. As fichas de segurança e a situação na Anvisa estão na biblioteca técnica, e os demais documentos podem ser pedidos ao comercial.</p></details></div>
</div></section>`;

const documento = (titulo, html) => `<section><div class="wrap"><div class="texto"><h1>${e(titulo)}</h1>${html}</div></div></section>`;

const privacidade = () => documento("Privacidade e cookies", `
<p>Esta política explica como a DULAR trata os dados pessoais de quem usa este site, de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
<h2>1. Quem é o controlador</h2>
<p>LS Produtos de Limpeza Ltda (DULAR Produtos de Limpeza), CNPJ 34.807.607/0001-08, com sede na Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG. Contato do encarregado pelo tratamento de dados: dpo@dular.com.br.</p>
<h2>2. Dados que coletamos e por quê</h2>
<ul>
<li><b style="font-weight:500">Contato e SAC:</b> nome, telefone, e-mail, cidade, estado e mensagem, para responder à sua solicitação. Em atendimentos sobre produto, também o produto, o lote e a validade informados.</li>
<li><b style="font-weight:500">Seja distribuidor:</b> nome, empresa, CNPJ, cidade, estado, perfil do negócio, telefone e e-mail, para o contato comercial que você pediu.</li>
<li><b style="font-weight:500">Área do representante:</b> quando estiver disponível, nome, e-mail, empresa e região, para dar acesso a tabelas e materiais.</li>
</ul>
<p>Usamos esses dados com base no seu consentimento, dado ao enviar o formulário, e para atender a pedidos feitos por você. Não pedimos dados além do necessário para cada finalidade.</p>
<h2>3. Cookies e medição de visitas</h2>
<p>Cookies são pequenos arquivos guardados no navegador para manter o site funcionando, lembrar preferências e medir visitas.</p>
<ul>
<li><b style="font-weight:500">Necessários:</b> indispensáveis para o funcionamento e a segurança do site e para guardar a sua escolha sobre cookies. Ficam sempre ativos.</li>
<li><b style="font-weight:500">Análise:</b> ajudam a entender como o site é usado, para melhorar o conteúdo. Só são ativados com o seu consentimento.</li>
<li><b style="font-weight:500">Marketing:</b> se forem ativadas ferramentas de anúncios, como as da Meta e do Google, elas só funcionarão com o seu consentimento, e esta página será atualizada com o nome de cada ferramenta.</li>
</ul>
<p>Você pode mudar a sua escolha a qualquer momento, apagando os dados deste site nas configurações do navegador. O aviso de cookies volta a aparecer na visita seguinte.</p>
<h2>4. WhatsApp e redes sociais</h2>
<p>Ao clicar em links para o WhatsApp ou para as redes sociais, você é levado a serviços de terceiros, que tratam os dados conforme as políticas deles.</p>
<h2>5. Compartilhamento</h2>
<p>A DULAR não vende dados pessoais. Os dados são compartilhados apenas com os fornecedores que ajudam a operar o site, como hospedagem e banco de dados, sob contrato e com medidas de segurança.</p>
<h2>6. Segurança e prazo de guarda</h2>
<p>Adotamos controle de acesso, criptografia na transmissão e registro de acessos. Os dados são guardados pelo tempo necessário para cumprir a finalidade ou obrigações legais e depois são excluídos.</p>
<h2>7. Seus direitos</h2>
<p>Você pode pedir a confirmação do tratamento, o acesso, a correção, a anonimização, a portabilidade e a exclusão dos seus dados, além de revogar o consentimento. Envie o pedido para dpo@dular.com.br ou pelo <a href="/contato/">formulário de contato</a>. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).</p>
<h2>8. Atualizações</h2>
<p>Esta política pode ser atualizada. A versão em vigor é sempre a publicada nesta página.</p>`);

const termos = () => documento("Termos de uso", `
<p>Ao usar este site, você concorda com os termos abaixo.</p>
<h2>1. Sobre o site</h2>
<p>Este site pertence à LS Produtos de Limpeza Ltda (DULAR Produtos de Limpeza), CNPJ 34.807.607/0001-08, e apresenta a empresa, os produtos e os canais de atendimento.</p>
<h2>2. Informações sobre os produtos</h2>
<p>As informações deste site são um resumo. O rótulo e a Ficha com Dados de Segurança de cada produto são os documentos oficiais de uso e de segurança e prevalecem em caso de diferença. Leia sempre o rótulo antes de usar.</p>
<p>Embalagens, versões e disponibilidade podem mudar sem aviso e variar conforme a região.</p>
<h2>3. Condições comerciais</h2>
<p>Este site não faz vendas. Preços, pedido mínimo e prazos são informados pela equipe comercial e valem apenas quando confirmados por ela.</p>
<h2>4. Marca e conteúdo</h2>
<p>A marca DULAR, o logotipo, os textos, as fotos e os documentos deste site pertencem à empresa ou são usados com autorização. A reprodução para fins comerciais depende de autorização por escrito.</p>
<h2>5. Uso dos formulários</h2>
<p>Ao enviar um formulário, você declara que as informações são verdadeiras. O tratamento dos dados segue a <a href="/privacidade/">política de privacidade</a>.</p>
<h2>6. Links externos</h2>
<p>O site pode ter links para serviços de terceiros, como WhatsApp e redes sociais. A DULAR não responde pelo conteúdo nem pelas políticas desses serviços.</p>
<h2>7. Lei aplicável</h2>
<p>Estes termos seguem as leis brasileiras. Fica eleito o foro da comarca de Ribeirão das Neves, MG, sem prejuízo do direito do consumidor de acionar o foro do seu domicílio.</p>`);

const representante = () => `<section><div class="wrap"><div class="texto">
  <p class="eyebrow" style="color:var(--vermelho)">Área do representante</p>
  <h1>O portal do representante está chegando.</h1>
  <p>Em breve, os representantes comerciais da DULAR terão um espaço com acesso por login para trabalhar com mais agilidade.</p>
  <ul><li>Tabelas de preço atualizadas por região.</li><li>Materiais de campanha e fotos dos produtos.</li><li>Fichas de segurança e documentos para licitação.</li></ul>
  <p>Já é representante e precisa de algum material agora? Fale com o comercial pelo <a href="/contato/">formulário de contato</a>.</p>
  <p>Quer representar a DULAR na sua região? Preencha o <a href="/seja-distribuidor/">cadastro comercial</a> e escolha o perfil "Representante comercial".</p>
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
  address: { "@type": "PostalAddress", streetAddress: "Rodovia BR-040, km 505 ao 509, Vale das Acácias", postalCode: "33830-123", addressLocality: "Ribeirão das Neves", addressRegion: "MG", addressCountry: "BR" },
};
const paginas = [
  ["/", { titulo: "DULAR Produtos de Limpeza | Indústria mineira desde 1988", descricao: "Fábrica, centro de distribuição e frota próprios em Ribeirão das Neves. Produtos de limpeza para o varejo e os lares de Minas Gerais e do Espírito Santo.", corpo: inicio(produtos), schema: organizacao }],
  ["/produtos/", { titulo: "Produtos | DULAR Produtos de Limpeza", descricao: "Catálogo DULAR: água sanitária, desinfetante, amaciante, lava roupas, detergente, limpa alumínio e mais, com embalagens e documentos técnicos.", corpo: listaProdutos(produtos), nav: "produtos" }],
  ["/biblioteca-tecnica/", { titulo: "Biblioteca técnica | DULAR", descricao: "Fichas com Dados de Segurança (FDS), fichas técnicas e situação na Anvisa dos produtos DULAR.", corpo: biblioteca(produtos), nav: "biblioteca" }],
  ["/sobre/", { titulo: "Sobre a DULAR | Desde 1988", descricao: "A DULAR fabrica produtos de limpeza em Minas Gerais desde 1988, com fábrica, centro de distribuição e frota próprios.", corpo: sobre(), nav: "sobre" }],
  ["/contato/", { titulo: "Contato e SAC | DULAR", descricao: "Fale com a DULAR: SAC, comercial, varejo e distribuidores. Telefones (31) 3627-8199 e 3627-7958.", corpo: contato(produtos), nav: "contato" }],
  ["/seja-distribuidor/", { titulo: "Seja distribuidor DULAR | Atacado e atacarejo em MG e ES", descricao: "Receba pedido mínimo, tabela e prazo de entrega da DULAR para a sua região. Indústria mineira com fábrica e frota próprias.", corpo: parceiro(), nav: "parceiro" }],
  ["/representante/", { titulo: "Área do representante | DULAR", descricao: "Portal do representante comercial DULAR, com tabelas, materiais de campanha e documentos. Em preparação.", corpo: representante(), nav: "representante" }],
  ["/privacidade/", { titulo: "Privacidade e cookies | DULAR", descricao: "Como a DULAR trata os dados enviados pelo site e como o site usa cookies, de acordo com a LGPD.", corpo: privacidade() }],
  ["/termos/", { titulo: "Termos de uso | DULAR", descricao: "Termos de uso do site da DULAR Produtos de Limpeza.", corpo: termos() }],
];
for (const p of produtos) {
  paginas.push([`/produtos/${p.slug}/`, {
    titulo: `${p.nome} | DULAR Produtos de Limpeza`,
    descricao: p.desc || p.ind || `${p.nome} DULAR: ${p.tipo}. ${resumo(p)}.`,
    corpo: produto(p), nav: "produtos",
    schema: { "@context": "https://schema.org", "@type": "Product", name: `${p.nome} DULAR`, category: p.tipo, brand: { "@type": "Brand", name: "DULAR" }, ...(p.desc || p.ind ? { description: p.desc || p.ind } : {}), url: `${SITE_URL}/produtos/${p.slug}/` },
  }]);
}
for (const [caminho, dados] of paginas) await escrever(caminho, pagina({ caminho, ...dados }));
await escrever("404.html", pagina({ caminho: "/404.html", titulo: "Página não encontrada | DULAR", descricao: "Página não encontrada.", corpo: simples("Não encontramos esta página", ["O endereço pode ter mudado ou sido digitado de outro jeito.", 'Volte ao <a href="/">início</a>, veja os <a href="/produtos/">produtos</a> ou <a href="/contato/">fale com a DULAR</a>.']) }));
await escrever("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginas.filter(([c]) => c !== "/representante/").map(([c]) => `  <url><loc>${e(SITE_URL + c)}</loc></url>`).join("\n")}\n</urlset>\n`);
await escrever("robots.txt", `User-agent: *\nAllow: /\nDisallow: /representante/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Site gerado em ${OUT}/ com ${paginas.length + 1} páginas.`);
