// Gerador do site DULAR. Sem dependências: `node build.mjs` cria a pasta dist/.
// Os produtos vêm do Supabase (só os publicados); se a rede falhar, usa data/produtos.json.
import { mkdir, writeFile, readFile, cp, rm } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";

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
  "Limpador de uso geral": "Limpeza geral e pesada",
  "Desincrustante ácido para uso geral": "Limpeza geral e pesada",
  "Saco de lixo": "Descartáveis",
  "Sabonete líquido": "Cuidado pessoal",
  "Limpador perfumado": "Limpeza geral e pesada",
};
// Linhas do catálogo: cada uma abre com o seu carro-chefe em destaque na página de produtos.
const LINHAS = [
  { id: "cloro-e-desinfeccao", nome: "Cloro e desinfecção", chefe: "agua-sanitaria", cor: "azul", palavra: "Cloro", frase: "Limpeza e desinfecção para a casa inteira, do banheiro à lavanderia." },
  { id: "roupas", nome: "Roupas", chefe: "lava-roupas-liquido", cor: "amarelo", palavra: "Roupas", frase: "Para lavar, amaciar e perfumar a roupa de toda a família." },
  { id: "cozinha", nome: "Cozinha", chefe: "limpa-aluminio", cor: "vermelho", palavra: "Cozinha", frase: "Louça limpa e alumínio brilhando no dia a dia da cozinha." },
  { id: "limpeza-geral-e-pesada", nome: "Limpeza geral e pesada", chefe: "limpa-tudo", cor: "noite", palavra: "Limpeza", frase: "Da manutenção diária à sujeira que pede um produto mais forte." },
  { id: "cuidado-pessoal", nome: "Cuidado pessoal", chefe: "sabonete-liquido-erva-doce", cor: "areia", palavra: "Mãos", frase: "Sabonetes líquidos perolizados para a higiene das mãos." },
  { id: "descartaveis", nome: "Descartáveis", chefe: "saco-de-lixo", cor: "grafite", palavra: "Facilit", frase: "Sacos para lixo para a casa e para o comércio." },
];
const FOTOS = JSON.parse(await readFile("data/fotos.json", "utf8"));
const foto = (slug, nome, extra = "") => FOTOS[slug] ? `<img src="/assets/img/${slug}.webp" alt="${e(nome)} DULAR" width="${FOTOS[slug][0]}" height="${FOTOS[slug][1]}" loading="lazy" decoding="async"${extra}>` : "";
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
        // Dados tirados das fichas técnicas e dos rótulos, mantidos no arquivo local.
        ...Object.fromEntries(["tec", "selos", "rodape", "dil", "grade"].filter((k) => antigo[k]).map((k) => [k, antigo[k]])),
      };
    });
  } catch (err) {
    console.log(`Supabase indisponível (${err.message}); usando data/produtos.json`);
    return local;
  }
}

let BUSCA = [];
// Pontos de venda aprovados pela DULAR para aparecer na busca por CEP: [nome, bairro, cidade, UF]. Vazio enquanto a lista não for aprovada.
const LOJAS = existsSync("data/lojas.json") ? JSON.parse(await readFile("data/lojas.json", "utf8")) : [];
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
<meta property="og:image" content="${SITE_URL}/assets/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" href="/assets/fontes/poppins-700.woff" as="font" type="font/woff" crossorigin>
<link rel="preload" href="/assets/fontes/poppins-300.woff" as="font" type="font/woff" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css">
<meta name="theme-color" content="#0A3FA8">
<script>(function(d){var m=window.matchMedia,c=m("(prefers-reduced-motion: reduce)").matches,f=m("(hover: hover) and (pointer: fine)").matches,w=window.innerWidth;d.className="js"+(c?"":" cenas");d.setAttribute("data-formato",w<700?"celular":(w<1100||!f||window.innerHeight<600)?"tablet":"computador");})(document.documentElement);</script>
${schema ? `<script type="application/ld+json">${json(schema)}</script>` : ""}
</head>
<body>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
<div class="progresso" aria-hidden="true"><i></i><i></i><i></i></div>
<header class="topo">
  <div class="wrap">
    <a class="marca" href="/" aria-label="DULAR, página inicial"><img src="/assets/logo.svg" alt="DULAR Produtos de Limpeza" width="151" height="88"></a>
    <button class="menu-botao" type="button" aria-expanded="false" aria-controls="menu"><span></span><span></span><span></span><b>Menu</b></button>
    <nav class="menu" id="menu" aria-label="Principal">
      ${item("/", "Início", "inicio")}
      ${item("/produtos/", "Produtos", "produtos")}
      ${item("/nossa-historia/", "Nossa História", "sobre")}
      ${item("/trabalhe-conosco/", "Trabalhe Conosco", "trabalhe")}
      ${item("/contato/", "Contato e SAC", "contato")}
      ${item("/representante/", "Área do Representante", "representante", "rep")}
    </nav>
    <button class="busca-botao" type="button" aria-label="Buscar produtos" aria-haspopup="dialog">${ICONE.lupa}</button>
  </div>
</header>
<main id="conteudo">
${corpo}
</main>
<footer class="rodape">
  <div class="wrap">
    <div class="rodape-marca">
      <img src="/assets/logo-branca.svg" alt="DULAR Produtos de Limpeza" width="151" height="88" loading="lazy">
      <p>Desde 1988 na casa dos mineiros.</p>
    </div>
    <div><b>Para empresas</b><a href="/seja-distribuidor/">Seja distribuidor</a><a href="/biblioteca-tecnica/">Biblioteca técnica</a><a href="/representante/">Área do Representante</a></div>
    <div><b>A DULAR</b><a href="/nossa-historia/">Nossa História</a><a href="/produtos/">Produtos</a><a href="/onde-encontrar/">Onde encontrar</a><a href="/dular-responde/">Dular Responde</a><a href="/trabalhe-conosco/">Trabalhe Conosco</a></div>
    <div><b>Atendimento</b><a href="/contato/">Contato e SAC</a>${FONES.map(([n, t]) => `<a class="fone" href="tel:${t}">${n}</a>`).join("")}${WHATS ? `<a href="https://wa.me/${WHATS}" rel="noopener">WhatsApp ${WHATS_FMT}</a>` : ""}<a href="mailto:sac@dularlimpeza.com.br">sac@dularlimpeza.com.br</a>${redes()}</div>
  </div>
  <div class="wrap rodape-fim">
    <span>LS Produtos de Limpeza Ltda · CNPJ 34.807.607/0001-08 · Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG · CEP 33.830-123</span>
    <span><a href="/privacidade/">Privacidade e cookies</a> · <a href="/termos/">Termos de uso</a></span>
  </div>
  <div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>
</footer>
<div class="busca-tela" id="busca" role="dialog" aria-modal="true" aria-label="Buscar produtos" hidden>
  <div class="busca-caixa"><div class="busca-linha">${ICONE.lupa}<input type="search" id="busca-campo" placeholder="O que você procura?" aria-label="Buscar produtos" autocomplete="off"><button type="button" class="busca-fechar" aria-label="Fechar a busca">✕</button></div><ul id="busca-lista"></ul></div>
</div>
<nav class="barra-m" aria-label="Atalhos">
  <a href="/"${nav === "inicio" ? ' aria-current="page"' : ""}>${ICONE.inicio}<span>Início</span></a>
  <a href="/produtos/"${nav === "produtos" ? ' aria-current="page"' : ""}>${ICONE.produtos}<span>Produtos</span></a>
  <a href="/onde-encontrar/"${nav === "onde" ? ' aria-current="page"' : ""}>${ICONE.onde}<span>Onde achar</span></a>
  <a href="/seja-distribuidor/"${nav === "parceiro" ? ' aria-current="page"' : ""}>${ICONE.loja}<span>Revender</span></a>
  ${WHATS ? `<a href="https://wa.me/${WHATS}" rel="noopener">${ICONE.conversa}<span>WhatsApp</span></a>` : `<a href="/contato/"${nav === "contato" ? ' aria-current="page"' : ""}>${ICONE.conversa}<span>Contato</span></a>`}
</nav>
${WHATS ? `<a class="zap" href="https://wa.me/${WHATS}" rel="noopener" aria-label="Falar com a DULAR no WhatsApp">${ICONE.conversa}<span>WhatsApp</span></a>` : ""}
<div class="cookies" id="cookies" role="dialog" aria-label="Aviso de cookies" hidden>
  <span><b style="font-weight:500">Sua privacidade importa.</b> Usamos recursos essenciais para o site funcionar e, com o seu consentimento, cookies de análise para medir as visitas e melhorar a sua experiência. Saiba mais na <a href="/privacidade/">política de privacidade</a>.</span>
  <div class="acoes">
    <button class="btn azul" type="button" data-cookie="todos">Aceitar todos</button>
    <button class="btn linha" type="button" data-cookie="essenciais">Só os essenciais</button>
  </div>
</div>
<script>window.DULAR=${json({ url: SUPABASE_URL, chave: SUPABASE_KEY, produtos: BUSCA, whats: WHATS, fone: FONES[0], lojas: LOJAS, geo: existsSync("assets/brasil.json") })};</script>
<script src="/assets/site.js" defer></script>
<script src="/assets/imersao.js" defer></script>
<script src="/assets/produtos.js" defer></script>
<script src="/assets/mapa.js" defer></script>
</body>
</html>
`;
}

const resumo = (p) => [p.versoes.join(", "), p.emb.join(" e ")].filter(Boolean).join(" · ") || "Embalagens a confirmar";
const card = (p) => `<a class="card" href="/produtos/${e(p.slug)}/" data-cat="${e(p.cat)}" data-amb="${ambientesDe(p.slug).map((a) => a.id).join(" ")}" data-busca="${e((p.nome + " " + p.tipo + " " + p.versoes.join(" ")).toLowerCase())}">
  <div class="foto">${foto(p.slug, p.nome, ` style="view-transition-name:p-${p.slug}"`) || `<span>${e(p.nome)}</span>`}</div>
  <div class="corpo"><span class="cat">${e(p.cat)}</span><h3>${e(p.nome)}</h3>${p.desc ? `<span class="desc">${e(p.desc)}</span>` : ""}<span class="emb">${e(resumo(p))}</span></div>
</a>`;
const faq = (itens) => `<div class="faq">${itens.map(([q, r]) => `<details><summary>${q}</summary><p>${r}</p></details>`).join("")}</div>`;
const dl = (linhas) => `<dl>${linhas.map(([a, b]) => `<dt>${e(a)}</dt><dd>${e(b)}</dd>`).join("")}</dl>`;
const campo = (id, rotulo, { tipo = "text", nome = id, obrigatorio = false, inteiro = false, opcoes = null, max = 160, auto = "off" } = {}) => {
  const req = obrigatorio ? " required" : "";
  let controle;
  if (opcoes) controle = `<select id="${id}" name="${nome}"${req}>${obrigatorio ? '<option value="" disabled selected>Selecione</option>' : '<option value="">Selecione</option>'}${opcoes.map((o) => `<option>${e(o)}</option>`).join("")}</select>`;
  else if (tipo === "area") controle = `<textarea id="${id}" name="${nome}" maxlength="${max}"${req}></textarea>`;
  else controle = `<input id="${id}" name="${nome}" type="${tipo}" maxlength="${max}" autocomplete="${auto}"${tipo === "tel" ? ' inputmode="tel"' : ""}${req}>`;
  return `<div class="campo${inteiro ? " inteiro" : ""}"><label for="${id}">${e(rotulo)}${obrigatorio ? "" : " (opcional)"}</label>${controle}</div>`;
};
const formulario = (tabela, campos, botao, extra = "") => `<form class="ficha" data-tabela="${tabela}"${extra} novalidate>
  <div class="campos">${campos.join("")}</div>
  <div class="pote" aria-hidden="true"><label for="${tabela}-site">Não preencha</label><input id="${tabela}-site" name="site" tabindex="-1" autocomplete="off"></div>
  <label class="aceite"><input type="checkbox" name="consentimento" required> <span>Concordo com o uso dos meus dados para o retorno deste contato, conforme a <a href="/privacidade/">política de privacidade</a>.</span></label>
  <div><button class="btn azul" type="submit">${e(botao)}</button></div>
  <p class="status" role="status"></p>
</form>`;

function inicio(produtos) {
  const por = (slug) => produtos.find((p) => p.slug === slug);
  const linhas = LINHAS.map((l, i) => ({ ...l, n: String(i + 1).padStart(2, "0"), chefe: por(l.chefe), itens: produtos.filter((p) => p.cat === l.nome) })).filter((l) => l.chefe);
  return `<section class="capa"><div class="wrap">
  <div class="capa-texto">
    <p class="eyebrow">Indústria mineira desde 1988</p>
    <h1>A casa bem cuidada tem uma marca.</h1>
    <p class="lead">Há mais de 35 anos a DULAR fabrica e entrega produtos de limpeza para os lares e o varejo de Minas Gerais e do Espírito Santo.</p>
    <div class="acoes"><a class="btn azul" href="/produtos/">Conhecer os produtos</a><a class="btn linha" href="/seja-distribuidor/">Quero revender DULAR</a></div>
  </div>
  <div class="palco">
    <span class="sol" data-px="0.10" aria-hidden="true"></span>
    <span class="arco" aria-hidden="true"></span>
    <div class="trio">
      ${foto("lava-roupas-liquido", "Lava Roupas Líquido", ' class="t1" data-px="-0.05"').replace(' loading="lazy"', "")}
      ${foto("agua-sanitaria", "Água Sanitária", ' class="t2" data-px="-0.11"').replace(' loading="lazy"', "")}
      ${foto("detergente-lava-loucas", "Detergente Lava Louças", ' class="t3" data-px="-0.02"').replace(' loading="lazy"', "")}
    </div>
    <span class="chao" aria-hidden="true"></span>
  </div>
</div></section>
<section class="provas"><div class="wrap">
  <div class="prova"><b>1988</b><span>Ano em que a DULAR começou a fabricar em Minas</span></div>
  <div class="prova"><b>MG e ES</b><span>Estados atendidos com frota própria</span></div>
  <div class="prova"><b>${LINHAS.length} linhas</b><span>Cloro, roupas, cozinha, limpeza geral e descartáveis</span></div>
  <div class="prova"><b>Anvisa</b><span>Saneantes regularizados e ficha de segurança de cada produto</span></div>
</div></section>
<section class="para-quem"><div class="wrap">
  <div class="cab" data-rev><div><p class="eyebrow verm">Para quem é a DULAR</p><h2>Do carrinho de compras à gôndola da sua loja.</h2></div></div>
  <div class="dois-publicos">
    <a class="publico azul" href="/seja-distribuidor/" data-rev>
      <p class="eyebrow">Para o seu negócio</p>
      <h3>Distribuidores, atacado, atacarejo e supermercados</h3>
      <ul><li>Fábrica, centro de distribuição e frota próprios</li><li>Representante comercial na sua região</li><li>Ficha de segurança e situação na Anvisa de cada produto</li></ul>
      <span class="seta">Receber condições comerciais</span>
    </a>
    <a class="publico sol" href="/produtos/" data-rev>
      <p class="eyebrow">Para sua casa</p>
      <h3>Limpeza e perfume para o dia a dia da família</h3>
      <ul><li>Produtos para roupa, cozinha, banheiro e quintal</li><li>Fragrâncias para escolher a que combina com a sua casa</li><li>Modo de uso e cuidados de cada produto</li></ul>
      <span class="seta">Ver os produtos</span>
    </a>
  </div>
</div></section>
<section class="vitrine"><div class="wrap">
  <div class="cab" data-rev><div><p class="eyebrow verm">Nossas linhas</p><h2>Cinco linhas para a casa inteira.</h2><p>Cada linha tem um produto que abre a porta. Conheça os carros-chefes da DULAR.</p></div><a class="btn linha" href="/produtos/">Ver todos os produtos</a></div>
  <div class="linhas-grade">
    ${linhas.map((l) => `<a class="linha-card" href="/produtos/#${l.id}" data-rev>
      <span class="num">${l.n}</span>
      <div class="linha-img">${foto(l.chefe.slug, l.chefe.nome)}</div>
      <h3>${e(l.nome)}</h3>
      <p>${e(l.itens.map((p) => p.nome).join(", "))}</p>
    </a>`).join("")}
  </div>
</div></section>
<section class="motivos"><div class="wrap">
  <div class="motivos-topo" data-rev><p class="eyebrow">Por que o varejo compra da DULAR</p><h2>Quem produz é quem entrega.</h2></div>
  <div class="motivos-lista">
    <div data-rev><span>01</span><h3>Estrutura própria</h3><p>Fábrica, centro de distribuição e frota em Ribeirão das Neves, na Grande Belo Horizonte.</p></div>
    <div data-rev><span>02</span><h3>Entrega em Minas e no Espírito Santo</h3><p>A logística própria acompanha o ritmo de reposição da sua loja nos dois estados.</p></div>
    <div data-rev><span>03</span><h3>Documentação em dia</h3><p>Saneantes regularizados na Anvisa e ficha de segurança de cada produto, abertas para consulta.</p></div>
    <div data-rev><span>04</span><h3>Marca que o cliente conhece</h3><p>Mais de 35 anos nas prateleiras e nas casas da região.</p></div>
  </div>
  <div class="acoes" data-rev><a class="btn sol" href="/seja-distribuidor/">Quero ser distribuidor</a><a class="btn claro" href="/biblioteca-tecnica/">Ver documentos técnicos</a></div>
</div></section>
<section class="perfume"><div class="wrap">
  <div class="perfume-texto" data-rev>
    <p class="eyebrow verm">Fragrâncias</p>
    <h2>O cheiro de casa limpa é parte do cuidado.</h2>
    <p>Amaciantes e desinfetantes em fragrâncias para a roupa e para os ambientes. Escolha a que combina com a sua casa.</p>
    <p class="rotulo">Amaciante de Roupas</p>
    <div class="notas"><span>Azul Intenso</span><span>Carinho</span><span>Encanto</span><span>Tradicional</span></div>
    <p class="rotulo">Desinfetante</p>
    <div class="notas"><span>Lavanda</span><span>Capim-limão</span><span>Eucalipto</span><span>Floral</span></div>
    <div class="acoes"><a class="btn azul" href="/produtos/amaciante-de-roupas/">Ver amaciantes</a><a class="btn linha" href="/produtos/desinfetante/">Ver desinfetantes</a></div>
  </div>
  <div class="perfume-palco">
    <span class="anel" data-px="0.08" aria-hidden="true"></span>
    ${foto("amaciante-de-roupas", "Amaciante de Roupas", ' class="f1" data-px="-0.06"')}
    ${foto("desinfetante", "Desinfetante", ' class="f2" data-px="-0.12"')}
  </div>
</div></section>
<section class="desde"><span class="fantasma" data-px="0.18" aria-hidden="true">1988</span><div class="wrap" data-rev>
  <p class="eyebrow verm">Nossa História</p>
  <h2>Desde 1988 na casa dos mineiros.</h2>
  <p>A DULAR nasceu em Minas Gerais e cresceu junto com as famílias e o comércio da região. A casinha vermelha com o sol nascendo, no nosso símbolo, lembra o motivo de tudo: cuidar bem do lar, todos os dias.</p>
  <a class="btn linha" href="/nossa-historia/">Conhecer a nossa história</a>
</div></section>
<section class="comecar"><div class="wrap">
  <div class="cab" data-rev><div><p class="eyebrow verm">Para revender</p><h2>Como começar a comprar.</h2><p>Três passos para a DULAR chegar à sua loja ou distribuidora.</p></div></div>
  <ol class="passos">
    <li data-rev><b>Conte sobre o seu negócio</b>Informe cidade, tipo de negócio e volume estimado no formulário.</li>
    <li data-rev><b>Receba as condições</b>O comercial retorna com pedido mínimo, tabela e prazo de entrega da sua região.</li>
    <li data-rev><b>Faça o primeiro pedido</b>Um representante acompanha o pedido e as reposições seguintes.</li>
  </ol>
</div></section>
<section class="duvidas"><div class="wrap duvidas-grade">
  <div data-rev><p class="eyebrow verm">Dúvidas</p><h2>Perguntas frequentes.</h2><p>Não encontrou a resposta? <a href="/contato/">Fale com a DULAR</a>.</p></div>
  ${faq([
    ["Onde encontro os produtos DULAR?", "Em supermercados, atacarejos e lojas de Minas Gerais e do Espírito Santo. Se não encontrar na sua cidade, fale com o SAC."],
    ["Qual é o pedido mínimo para revender?", "Varia conforme a região e o tipo de negócio. Preencha o formulário de distribuidor e o comercial informa as condições da sua cidade."],
    ["A DULAR entrega na minha cidade?", "A DULAR atende Minas Gerais e Espírito Santo com frota própria. Informe a sua cidade no formulário para confirmar a rota de entrega."],
    ["Onde encontro a ficha de segurança de um produto?", "Na biblioteca técnica, com o código da ficha e a situação na Anvisa de cada produto."],
    ["Como registro uma dúvida ou reclamação sobre um produto?", "Pelo formulário de contato, no motivo SAC. Tenha a embalagem em mãos para informar o lote e a validade."],
  ])}
</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Leve a DULAR para a sua região.</h2>
  <p>Pedido mínimo, tabela e prazo de entrega, direto com o comercial.</p>
  <div class="acoes"><a class="btn azul" href="/seja-distribuidor/">Falar com o comercial</a><a class="btn linha-escura" href="/contato/">Contato e SAC</a></div>
</div></section>`;
}

// Home opção B: blocos de tela cheia, um produto por vez, texto centralizado e imagem grande.
function inicioB(produtos) {
  const por = (slug) => produtos.find((p) => p.slug === slug);
  const bloco = (slug, cor, frase, extra = "") => {
    const p = por(slug); if (!p) return "";
    return `<section class="bloco-p b-${cor}${extra}"><span class="fantasma" data-px="0.24" aria-hidden="true">${e(p.nome.split(" ")[0])}</span><div class="wrap">
    <div class="bloco-txt" data-rev><h2>${e(p.nome)}</h2><p>${frase}</p>
      <div class="acoes"><a class="btn cheio" href="/produtos/${e(p.slug)}/">Saiba mais</a><a class="btn vazado" href="/seja-distribuidor/">Quero revender</a></div></div>
    <div class="bloco-img" data-zoom><span class="halo" data-px="0.14" aria-hidden="true"></span>${foto(p.slug, p.nome, ' data-px="-0.07"')}</div>
  </div></section>`;
  };
  const meio = (slug, cor, frase) => {
    const p = por(slug); if (!p) return "";
    return `<a class="meio b-${cor}" href="/produtos/${e(p.slug)}/" data-rev>
      <div class="bloco-txt"><h3>${e(p.nome)}</h3><p>${frase}</p><span class="seta">Saiba mais</span></div>
      <div class="meio-img">${foto(p.slug, p.nome, ' data-px="-0.04"')}</div></a>`;
  };
  return `<section class="capa-b"><div class="wrap">
  <div class="capa-b-txt">
    <p class="eyebrow verm">Desde 1988 · Indústria mineira</p>
    <h1>A casa bem cuidada tem uma marca.</h1>
    <p class="lead">Produtos de limpeza feitos em Minas para os lares e o varejo de Minas Gerais e do Espírito Santo.</p>
    <div class="acoes"><a class="btn cheio" href="/produtos/">Conhecer os produtos</a><a class="btn vazado" href="/seja-distribuidor/">Quero revender</a></div>
  </div>
  <div class="capa-b-img" data-zoom>
    ${foto("limpa-aluminio", "Limpa Alumínio", ' class="k1" data-px="-0.02"').replace(' loading="lazy"', "")}
    ${foto("lava-roupas-liquido", "Lava Roupas Líquido", ' class="k2" data-px="-0.07"').replace(' loading="lazy"', "")}
    ${foto("agua-sanitaria", "Água Sanitária", ' class="k3" data-px="-0.13"').replace(' loading="lazy"', "")}
    ${foto("detergente-lava-loucas", "Detergente Lava Louças", ' class="k4" data-px="-0.05"').replace(' loading="lazy"', "")}
    ${foto("acido-muriatico", "Ácido Muriático", ' class="k5" data-px="-0.01"').replace(' loading="lazy"', "")}
  </div>
</div></section>
<section class="amaciante-b"><div class="wrap">
  <div class="bloco-txt" data-rev>
    <p class="eyebrow">Amaciante de Roupas DULAR</p>
    <h2>Quatro fragrâncias. Uma roupa que dá gosto de vestir.</h2>
    <p>Roupa macia e perfumada, com cápsulas de perfume, em embalagens de 2 e 5 litros.</p>
    <div class="acoes"><a class="btn cheio" href="/produtos/amaciante-de-roupas/">Saiba mais</a><a class="btn vazado" href="/seja-distribuidor/">Quero revender</a></div>
  </div>
  <div class="fila" data-zoom>
    <figure data-px="-0.03">${foto("amaciante-de-roupas", "Amaciante Azul Intenso")}<figcaption>Azul Intenso</figcaption></figure>
    <figure data-px="-0.09">${foto("amaciante-carinho", "Amaciante Carinho")}<figcaption>Carinho</figcaption></figure>
    <figure data-px="-0.06">${foto("amaciante-tradicional", "Amaciante Tradicional")}<figcaption>Tradicional</figcaption></figure>
    <figure class="clara" data-px="-0.12">${foto("amaciante-encanto", "Amaciante Encanto")}<figcaption>Encanto</figcaption></figure>
  </div>
  <a class="lancamento" href="/produtos/amaciante-concentrado/" data-rev><span class="selo">Lançamento</span><span><b>Amaciante Concentrado DULAR</b>Nas fragrâncias Sublime e Pétalas de Verão. 1 litro rende 4 litros.</span><span class="seta">Conhecer o lançamento</span></a>
</div></section>
${bloco("agua-sanitaria", "azul", "Limpeza e desinfecção para a casa inteira.")}
${bloco("limpa-tudo", "nevoa", "Limpador concentrado para a casa toda.")}
${bloco("lava-roupas-liquido", "amarelo", "Roupa limpa para o dia a dia da família.")}
<section class="grade-meios"><div class="wrap">
  ${meio("limpa-aluminio", "branco", "O brilho do alumínio de volta.")}
  ${meio("detergente-lava-loucas", "azul", "Para a louça de todo dia.")}
  ${meio("acido-muriatico", "amarelo", "Para a limpeza pesada.")}
  ${meio("desinfetante", "noite", "Desinfeta e perfuma.")}
  ${meio("limpador-perfumado", "escuro", "DULAR Perfumes: limpa e perfuma a casa.")}
  ${meio("sabonete-liquido-erva-doce", "branco", "Sabonete líquido perolizado.")}
</div><div class="wrap" style="text-align:center;margin-top:36px;display:block"><a class="btn vazado" href="/produtos/">Ver todos os produtos</a></div></section>
<section class="frase-b"><span class="sol-b" data-px="0.3" aria-hidden="true"></span><div class="wrap" data-rev>
  <h2 data-px="-0.06">Mais que limpeza.</h2>
  <p>Produtos que levam conforto e bem-estar para dentro de casa.</p>
</div></section>
<section class="destaques"><div class="wrap">
  <h2 data-rev>Por que a DULAR.</h2>
  <div class="trilho" id="trilho" tabindex="0" aria-label="Destaques da DULAR">
    <article class="d-card d-azul"><p class="d-num">1988</p><h3>Mais de 35 anos na casa dos mineiros.</h3><p>Uma marca que passou de geração em geração.</p></article>
    <article class="d-card d-escuro"><p class="d-num">100%</p><h3>Quem produz é quem entrega.</h3><p>Fábrica, centro de distribuição e frota próprios em Ribeirão das Neves.</p></article>
    <article class="d-card d-sol"><p class="d-num">MG + ES</p><h3>Dois estados atendidos.</h3><p>Do supermercado ao atacarejo, com representante na sua região.</p></article>
    <article class="d-card d-verm"><p class="d-num">8</p><h3>Fragrâncias para escolher.</h3><p>Quatro nos amaciantes e quatro nos desinfetantes.</p></article>
    <article class="d-card d-claro"><p class="d-num">FDS</p><h3>Documentação aberta.</h3><p>Ficha de segurança de cada produto disponível para consulta.</p></article>
  </div>
  <div class="trilho-nav"><button type="button" class="t-btn" data-trilho="-1" aria-label="Destaque anterior">‹</button><button type="button" class="t-btn" data-trilho="1" aria-label="Próximo destaque">›</button></div>
</div></section>
<section class="grade-meios publicos-b"><div class="wrap">
  <a class="meio b-azul alto" href="/seja-distribuidor/" data-rev><div class="bloco-txt"><p class="eyebrow">Para o seu negócio</p><h3>Leve a DULAR para a sua loja.</h3><p>Pedido mínimo, tabela e prazo de entrega, direto com o comercial.</p><span class="seta">Quero revender</span></div></a>
  <a class="meio b-amarelo alto" href="/produtos/" data-rev><div class="bloco-txt"><p class="eyebrow">Para sua casa</p><h3>Limpeza e perfume para o dia a dia.</h3><p>Conheça os produtos, o modo de uso e os cuidados de cada um.</p><span class="seta">Ver os produtos</span></div></a>
</div></section>
<section class="historia-b"><div class="wrap" data-rev>
  <img src="/assets/logo-branca.svg" alt="" width="220" height="128" loading="lazy" data-px="-0.1">
  <h2>Desde 1988 na casa dos mineiros.</h2>
  <p>A casinha vermelha com o sol nascendo lembra o motivo de tudo: cuidar bem do lar, todos os dias.</p>
  <a class="btn cheio" href="/nossa-historia/">Conhecer a nossa história</a>
</div></section>
<section class="duvidas"><div class="wrap duvidas-grade">
  <div data-rev><h2>Perguntas frequentes.</h2><p>Não encontrou a resposta? <a href="/contato/">Fale com a DULAR</a>.</p></div>
  ${faq([
    ["Onde encontro os produtos DULAR?", "Em supermercados, atacarejos e lojas de Minas Gerais e do Espírito Santo. Se não encontrar na sua cidade, fale com o SAC."],
    ["Qual é o pedido mínimo para revender?", "Varia conforme a região e o tipo de negócio. Preencha o formulário de distribuidor e o comercial informa as condições da sua cidade."],
    ["A DULAR entrega na minha cidade?", "A DULAR atende Minas Gerais e Espírito Santo com frota própria. Informe a sua cidade no formulário para confirmar a rota de entrega."],
    ["Onde encontro a ficha de segurança de um produto?", "Na biblioteca técnica, com o código da ficha e a situação na Anvisa de cada produto."],
  ])}
</div></section>`;
}

// ===== Versão imersiva =====
// Número do rótulo (atendimento ao consumidor). Confirmar com a DULAR se atende por WhatsApp; vazio desliga o atalho.
const WHATS = process.env.WHATS ?? "5531995816617";
const CIDADES = JSON.parse(await readFile("assets/cidades.json", "utf8"));
const WHATS_FMT = WHATS.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
const FONES = [["(31) 3627-8199", "+553136278199"], ["(31) 3627-7958", "+553136277958"]];
// Redes sociais do rodapé. Os endereços vêm de variáveis de ambiente; sem endereço confirmado, o ícone aparece sem link.
const REDES = [
  { id: "facebook", nome: "Facebook", icone: "facebook-f", url: process.env.URL_FACEBOOK || "" },
  { id: "instagram", nome: "Instagram", icone: "instagram", url: process.env.URL_INSTAGRAM ?? "https://www.instagram.com/dularlimpeza/" },
  { id: "linkedin", nome: "LinkedIn", icone: "linkedin-in", url: process.env.URL_LINKEDIN || "" },
  { id: "youtube", nome: "YouTube", icone: "youtube", url: process.env.URL_YOUTUBE || "" },
  { id: "tiktok", nome: "TikTok", icone: "tiktok", url: process.env.URL_TIKTOK || "" },
];
for (const r of REDES) r.svg = (await readFile(`assets/redes/${r.icone}.svg`, "utf8")).trim().replace("<svg ", '<svg aria-hidden="true" focusable="false" width="20" height="20" ');
const redes = () => `<div class="redes">${REDES.map((r) => r.url
  ? `<a class="rede" href="${e(r.url)}" rel="noopener" aria-label="DULAR no ${r.nome}" title="${r.nome}">${r.svg}</a>`
  : `<span class="rede pendente" role="img" aria-label="${r.nome}: perfil a confirmar" title="${r.nome}: perfil a confirmar">${r.svg}</span>`).join("")}</div>`;
// Limpeza por ambiente: os produtos de cada cômodo saem das indicações das fichas técnicas.
const AMBIENTES = [
  { id: "cozinha", nome: "Cozinha", frase: "Louça, panelas, pia e lixeira.", itens: ["detergente-lava-loucas", "limpa-aluminio", "limpa-tudo", "agua-sanitaria", "saco-de-lixo"] },
  { id: "banheiro", nome: "Banheiro", frase: "Vaso, ralos, pisos e a higiene das mãos.", itens: ["agua-sanitaria", "desinfetante", "super-cloro", "limpa-tudo", "sabonete-liquido-erva-doce"] },
  { id: "lavanderia", nome: "Lavanderia", frase: "Roupa lavada, macia e perfumada.", itens: ["lava-roupas-liquido", "amaciante-de-roupas", "amaciante-concentrado", "lava-roupas-de-coco", "agua-sanitaria"] },
  { id: "sala-e-quartos", nome: "Sala e quartos", frase: "Pisos e móveis limpos e perfumados.", itens: ["limpador-perfumado", "limpa-tudo"] },
  { id: "area-externa", nome: "Área externa", frase: "Pisos, rejuntes e paredes externas.", itens: ["acido-muriatico", "super-cloro", "agua-sanitaria", "saco-de-lixo"] },
];
const ambientesDe = (slug) => AMBIENTES.filter((a) => a.itens.includes(slug));
const JORNADA = [
  ["Mistura no tanque", "As matérias-primas viram a fórmula de cada produto."],
  ["Envase e rotulagem", "Frascos cheios, tampados e rotulados na linha de produção."],
  ["Laboratório", "Cada lote passa pelo controle de qualidade antes de sair."],
  ["Centro de distribuição", "Paletes organizados e pedidos separados para a entrega."],
  ["Frota própria", "Os caminhões da DULAR levam a carga até o distribuidor e o mercado."],
  ["Gôndola", "O produto chega à prateleira e, de lá, à sua casa."],
];
// Dular Responde: respostas tiradas dos rótulos e das fichas de segurança.
const RESPONDE = [
  ["Posso misturar água sanitária com outros produtos?", "Não. A mistura com ácidos ou com produtos à base de amônia produz gases tóxicos. Use cada produto sozinho e siga o rótulo."],
  ["Como diluir a água sanitária para a limpeza geral?", "Dilua 200 ml para cada 5 litros de água. Aplique e, se necessário, deixe agir por 15 minutos. Enxágue em seguida."],
  ["Posso usar água sanitária em roupa colorida?", "Não. O rótulo orienta não usar em roupas coloridas nem em tecidos de seda, lã, couro, lycra e acetinados."],
  ["O Limpa Alumínio pode ser usado em inox?", "Não. O rótulo orienta não usar sobre metais ferrosos, inox ou superfícies pintadas, nem em superfícies aquecidas."],
  ["Como tirar marca de fritura da panela de alumínio?", "Aplique o Limpa Alumínio direto no recipiente, deixe agir por alguns minutos, enxágue e lave de novo com detergente. Use luvas."],
  ["Onde coloco o amaciante na máquina?", "No compartimento de amaciante da lavadora ou no último enxágue, na medida indicada no rótulo. Não aplique direto sobre as roupas."],
  ["Como guardar os produtos de limpeza?", "Na embalagem original, fechada, em local fresco e protegido do sol e do calor, fora do alcance de crianças e animais domésticos. Não reutilize a embalagem vazia para outros fins."],
  ["O que fazer se o produto atingir os olhos ou for ingerido?", "Se atingir os olhos ou a pele, lave imediatamente com água em abundância. Em caso de ingestão, não provoque vômito e procure o Centro de Informação e Assistência Toxicológica ou um médico, levando a embalagem ou o rótulo. O telefone do centro vem no rótulo."],
  ["Onde encontro o lote e a validade?", "O lote e a data de fabricação vêm impressos no frasco ou no rótulo. O prazo de validade, contado a partir da fabricação, também está no rótulo. Tenha esses dados em mãos ao falar com o SAC."],
  ["Onde encontro a ficha de segurança de um produto?", "Na biblioteca técnica do site, com o código da Ficha com Dados de Segurança e a situação na Anvisa de cada produto."],
];
const ic = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONE = {
  inicio: ic('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  produtos: ic('<path d="M10 2h4v3l2 3v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l2-3z"/><path d="M8 13h8"/>'),
  onde: ic('<path d="M12 22s7-6.200 7-12a7 7 0 1 0-14 0c0 5.800 7 12 7 12z"/><circle cx="12" cy="10" r="2.500"/>'),
  loja: ic('<path d="M4 10l1-5h14l1 5"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>'),
  conversa: ic('<path d="M21 12a8 8 0 0 1-11.800 7L4 20l1.200-4.500A8 8 0 1 1 21 12z"/>'),
  lupa: ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.300-4.300"/>'),
};
const CAMINHAO = `<svg class="j-caminhao" viewBox="0 0 90 56" aria-hidden="true"><rect x="2" y="8" width="52" height="30" rx="5" fill="#FFCC29"/><path d="M54 16h16l12 12v10H54z" fill="#fff"/><path d="M60 20h9l7 8H60z" fill="#0A3FA8"/><circle cx="20" cy="42" r="8" fill="#14213D" stroke="#fff" stroke-width="3"/><circle cx="68" cy="42" r="8" fill="#14213D" stroke="#fff" stroke-width="3"/></svg>`;
const numero = (n) => n.toLocaleString("pt-BR");
const UF_NOME = { MG: "Minas Gerais", SP: "São Paulo", PR: "Paraná", ES: "Espírito Santo", SC: "Santa Catarina", RS: "Rio Grande do Sul", RJ: "Rio de Janeiro", BA: "Bahia", GO: "Goiás", RN: "Rio Grande do Norte", DF: "Distrito Federal", PE: "Pernambuco", TO: "Tocantins", PA: "Pará", CE: "Ceará", MS: "Mato Grosso do Sul" };
const vaga = (titulo, texto) => `<div class="video-vaga"><span>▶</span><p><b>${titulo}</b> ${texto}</p></div>`;

function inicioC(produtos) {
  const por = (slug) => produtos.find((p) => p.slug === slug);
  const vt = (slug) => ` style="view-transition-name:p-${slug}"`;
  const semLazy = (h) => h.replace(' loading="lazy"', "");
  const painel = (slug, cor, frase) => {
    const p = por(slug); if (!p) return "";
    return `<article class="painel b-${cor}" data-painel>
    <span class="fantasma" aria-hidden="true">${e(p.nome.split(" ")[0])}</span>
    <div class="painel-in">
      <div class="bloco-txt"><p class="eyebrow">${e(p.cat)}</p><h2 data-palavras>${e(p.nome)}</h2><p>${frase}</p>
        <div class="acoes"><a class="btn cheio" href="/produtos/${e(p.slug)}/">Saiba mais</a><a class="btn vazado" href="/seja-distribuidor/">Quero revender</a></div></div>
      <div class="painel-img" data-tilt><span class="halo" aria-hidden="true"></span>${foto(p.slug, p.nome, vt(p.slug))}</div>
    </div>
  </article>`;
  };
  const meio = (slug, cor, frase) => {
    const p = por(slug); if (!p) return "";
    return `<a class="meio b-${cor}" href="/produtos/${e(p.slug)}/" data-rev>
      <div class="bloco-txt"><h3>${e(p.nome)}</h3><p>${frase}</p><span class="seta">Saiba mais</span></div>
      <div class="meio-img">${foto(p.slug, p.nome, ` data-px="-0.04"${vt(p.slug)}`)}</div></a>`;
  };
  const fragr = [["amaciante-de-roupas", "Azul Intenso"], ["amaciante-carinho", "Carinho"], ["amaciante-tradicional", "Tradicional"], ["amaciante-encanto", "Encanto"]];
  const faixa = `<span>Desde 1988<i>✦</i>Feito em Minas<i>✦</i>Mais que limpeza<i>✦</i>Da fábrica à gôndola<i>✦</i></span>`;
  const clientes = Math.floor(CIDADES.clientes / 100) * 100;
  return `<section class="capa-c" data-cena="capa"><div class="capa-pin">
  <div class="wrap capa-grade">
    <div class="capa-txt">
      <div class="chave" role="group" aria-label="Escolha o seu perfil"><button type="button" data-publico="casa" aria-pressed="true">Para sua casa</button><button type="button" data-publico="negocio" aria-pressed="false">Para o seu negócio</button></div>
      <h1><span data-so="casa" data-palavras>A casa bem cuidada tem uma marca.</span><span data-so="negocio" data-palavras hidden>Da nossa fábrica para a sua gôndola.</span></h1>
      <p class="lead"><span data-so="casa">Produtos de limpeza feitos em Minas para o dia a dia da sua família.</span><span data-so="negocio" hidden>Indústria mineira com fábrica, centro de distribuição e frota próprios. Desde 1988.</span></p>
      <div class="acoes" data-so="casa"><a class="btn cheio" href="/produtos/">Ver os produtos</a><a class="btn vazado" href="/onde-encontrar/">Onde encontrar</a></div>
      <div class="acoes" data-so="negocio" hidden><a class="btn cheio" href="/seja-distribuidor/">Quero revender</a><a class="btn vazado" href="/biblioteca-tecnica/">Documentos técnicos</a></div>
    </div>
  </div>
  <p class="capa-fim" aria-hidden="true">Desde 1988 na casa dos mineiros.</p>
  <div class="capa-palco">
    <span class="c-sol" aria-hidden="true"></span><span class="c-arco" aria-hidden="true"></span>
    <div class="trio-c">
      ${foto("limpa-aluminio", "Limpa Alumínio", ' class="g1"')}
      ${foto("lava-roupas-liquido", "Lava Roupas Líquido", ' class="g2"')}
      ${semLazy(foto("agua-sanitaria", "Água Sanitária", ' class="g3" fetchpriority="high"'))}
      ${semLazy(foto("amaciante-de-roupas", "Amaciante de Roupas", ' class="g4"'))}
      ${semLazy(foto("limpa-tudo", "Limpa Tudo", ' class="g5"'))}
    </div>
    <canvas class="espuma" aria-hidden="true"></canvas>
  </div>
  <span class="role" aria-hidden="true"><i></i>Role</span>
</div></section>
<div class="faixa-m" aria-hidden="true"><div class="faixa-trilho">${faixa}${faixa}</div></div>
<section class="manifesto" id="manifesto" data-grupo="casa"><span class="sol-b" data-px="0.3" aria-hidden="true"></span><div class="wrap">
  <p class="eyebrow">Mais que limpeza</p>
  <h2 data-scrub>Mais que limpeza. Produtos que levam conforto e bem-estar para dentro de casa.</h2>
</div></section>
<section class="cena-am" data-cena="amaciante" data-grupo="casa" data-ativo="0"><div class="am-pin">
  <div class="wrap am-topo"><p class="eyebrow">Amaciante de Roupas DULAR</p><h2>Quatro fragrâncias. Uma roupa que dá gosto de vestir.</h2>
    <ol class="am-nomes" aria-label="Fragrâncias">${fragr.map(([, nome], k) => `<li><button type="button" data-am="${k}"${k ? "" : ' class="on"'}>${nome}</button></li>`).join("")}</ol>
    <p class="am-nota">Com cápsulas de perfume, em embalagens de 2 e 5 litros.</p>
  </div>
  <div class="am-palco">
    <span class="am-fantasma" aria-hidden="true">${fragr[0][1]}</span>
    ${fragr.map(([slug, nome], k) => `<figure class="am-item${k ? "" : " ativo"}" style="--k:${k}" data-nome="${nome}">${foto(slug, "Amaciante " + nome, k ? "" : vt("amaciante-de-roupas"))}<figcaption><b>${nome}</b><span>Com cápsulas de perfume, em 2 e 5 litros</span></figcaption></figure>`).join("")}
  </div>
  <div class="wrap am-base">
    <div class="am-pontos" aria-hidden="true"><i class="on"></i><i></i><i></i><i></i></div>
    <div class="acoes"><a class="btn cheio" href="/produtos/amaciante-de-roupas/">Saiba mais</a><a class="btn vazado" href="/seja-distribuidor/">Quero revender</a></div>
    <a class="lancamento" href="/produtos/amaciante-concentrado/"><span class="selo">Lançamento</span><span><b>Amaciante Concentrado DULAR</b>Nas fragrâncias Sublime e Pétalas de Verão. 1 litro rende 4 litros.</span><span class="seta">Conhecer o lançamento</span></a>
  </div>
</div></section>
<section class="pilha" data-grupo="casa">
  ${painel("agua-sanitaria", "azul", "Limpeza e desinfecção para a casa inteira.")}
  ${painel("limpa-tudo", "nevoa", "Limpador concentrado para a casa toda.")}
  ${painel("lava-roupas-liquido", "amarelo", "Roupa limpa para o dia a dia da família.")}
</section>
<section class="ambientes" id="limpeza-por-ambiente" data-grupo="casa" data-amb-ativo="cozinha"><div class="wrap">
  <div class="amb-topo"><p class="eyebrow verm">Limpeza por ambiente</p><h2 data-palavras>Cada canto da casa tem o seu produto.</h2></div>
  <div class="amb-grade">
    <div class="amb-lista" role="tablist" aria-label="Ambientes da casa">
      ${AMBIENTES.map((a, k) => `<button type="button" role="tab" id="amb-t-${a.id}" aria-controls="amb-p-${a.id}" aria-selected="${k === 0}" tabindex="${k ? -1 : 0}" data-amb="${a.id}"><span>0${k + 1}</span>${e(a.nome)}</button>`).join("")}
    </div>
    <div class="amb-paineis">
      ${AMBIENTES.map((a, k) => `<div class="amb-painel" role="tabpanel" id="amb-p-${a.id}" aria-labelledby="amb-t-${a.id}"${k ? " hidden" : ""}>
        <p class="amb-frase">${e(a.frase)}</p>
        <div class="amb-prods">${a.itens.map(por).filter(Boolean).map((p) => `<a class="amb-prod" href="/produtos/${e(p.slug)}/">${foto(p.slug, p.nome) || `<i>${e(p.nome[0])}</i>`}<span>${e(p.nome)}</span></a>`).join("")}</div>
      </div>`).join("")}
    </div>
  </div>
</div></section>
<section class="grade-meios" data-grupo="casa"><div class="wrap">
  ${meio("limpa-aluminio", "branco", "O brilho do alumínio de volta.")}
  ${meio("detergente-lava-loucas", "azul", "Para a louça de todo dia.")}
  ${meio("acido-muriatico", "amarelo", "Para a limpeza pesada.")}
  ${meio("desinfetante", "noite", "Desinfeta e perfuma.")}
  ${meio("limpador-perfumado", "escuro", "DULAR Perfumes: limpa e perfuma a casa.")}
  ${meio("sabonete-liquido-erva-doce", "branco", "Sabonete líquido perolizado.")}
</div><div class="wrap" style="text-align:center;margin-top:36px;display:block"><a class="btn vazado" href="/produtos/">Ver todos os produtos</a></div></section>
${existsSync("assets/video/institucional.mp4")
    ? `<section class="video-produto video-inst"><div class="wrap"><p class="eyebrow verm">Conheça a DULAR</p><h2>A fábrica por dentro.</h2><video controls playsinline preload="metadata"${existsSync("assets/video/institucional.jpg") ? ' poster="/assets/video/institucional.jpg"' : ""}><source src="/assets/video/institucional.mp4" type="video/mp4"></video></div></section>`
    : `<section class="video-produto video-inst" data-so-previa hidden><div class="wrap"><p class="eyebrow verm">Conheça a DULAR</p><h2>A fábrica por dentro.</h2>${vaga("Vídeo institucional.", "Espaço reservado para o vídeo da fábrica, que entra depois da gravação de 18/12. Este bloco só aparece na prévia.")}</div></section>`}
<section class="forca" data-grupo="negocio"><div class="wrap">
  <div class="forca-txt"><p class="eyebrow verm">A força da DULAR</p><h2 data-palavras>Uma indústria mineira que chega longe.</h2></div>
  <div class="forca-nums">
    <div><b data-conta="1988" data-cru>1988</b><span>Ano de fundação</span></div>
    <div><b data-conta="${clientes}" data-suf="+">${numero(clientes)}+</b><span>Clientes na carteira</span></div>
    <div><b data-conta="${CIDADES.cidades}">${numero(CIDADES.cidades)}</b><span>Cidades com clientes DULAR</span></div>
    <div><b data-conta="${CIDADES.estados}">${CIDADES.estados}</b><span>Estados</span></div>
  </div>
  <div class="mapa-caixa"><canvas class="mapa" data-mapa role="img" aria-label="Mapa de pontos com as principais cidades atendidas pela DULAR, concentradas em Minas Gerais"></canvas><p class="mapa-leg"><span><i></i>Fábrica, em Ribeirão das Neves</span><span><i class="p2"></i>Principais cidades atendidas</span></p></div>
  <div class="acoes"><a class="btn cheio" href="/onde-encontrar/">Tem DULAR na minha cidade?</a></div>
</div></section>
<section class="jornada" data-cena="jornada" data-grupo="negocio" id="do-tanque-a-gondola"><div class="j-pin">
  <div class="wrap j-topo"><p class="eyebrow">Do tanque à gôndola</p><h2>O caminho de cada produto, da fábrica até a sua casa.</h2></div>
  <div class="wrap j-via">
    <div class="j-linha" aria-hidden="true"><i class="j-fill"></i>${CAMINHAO}</div>
    <ol class="j-etapas">${JORNADA.map(([t, d], k) => `<li><span>0${k + 1}</span><h3>${t}</h3><p>${d}</p></li>`).join("")}</ol>
  </div>
</div></section>
<section class="b2b-c" data-grupo="negocio"><div class="wrap">
  <div class="cab" data-rev><div><p class="eyebrow verm">Para o seu negócio</p><h2>Leve a DULAR para a sua loja.</h2><p>Três passos para começar a comprar direto da indústria.</p></div><a class="btn cheio" href="/seja-distribuidor/">Quero receber as condições</a></div>
  <ol class="passos">
    <li data-rev><b>Conte sobre o seu negócio</b>Informe cidade, tipo de negócio e volume estimado no formulário.</li>
    <li data-rev><b>Receba as condições</b>O comercial retorna com pedido mínimo, tabela e prazo de entrega da sua região.</li>
    <li data-rev><b>Faça o primeiro pedido</b>Um representante acompanha o pedido e as reposições seguintes.</li>
  </ol>
</div></section>
<section class="duvidas responde-c"><div class="wrap duvidas-grade">
  <div data-rev><p class="eyebrow verm">Dular Responde</p><h2>Dúvidas de uso, com o rótulo na mão.</h2><p>Respostas curtas sobre o uso seguro dos produtos, tiradas dos rótulos e das fichas de segurança.</p><a class="btn vazado" href="/dular-responde/">Ver todas as respostas</a></div>
  ${faq(RESPONDE.slice(0, 4))}
</div></section>
<section class="historia-b"><div class="wrap" data-rev>
  <img src="/assets/logo-branca.svg" alt="" width="220" height="128" loading="lazy" data-px="-0.1">
  <h2>Desde 1988 na casa dos mineiros.</h2>
  <p>A casinha vermelha com o sol nascendo lembra o motivo de tudo: cuidar bem do lar, todos os dias.</p>
  <a class="btn cheio" href="/nossa-historia/">Conhecer a nossa história</a>
</div></section>`;
}

const responde = () => `<section class="pg-topo"><div class="wrap">
  <p class="eyebrow verm">Dular Responde</p>
  <h1>Dúvidas de uso, com o rótulo na mão.</h1>
  <p class="lead">Respostas curtas sobre o uso seguro dos produtos de limpeza, tiradas dos rótulos e das fichas de segurança da DULAR.</p>
</div></section>
<section><div class="wrap duvidas-grade">
  <div><h2>Uso seguro em casa.</h2><p>Na dúvida, vale sempre o que está no rótulo do produto.</p><p>Não achou a sua pergunta? <a href="/contato/">Fale com o SAC</a>.</p></div>
  ${faq(RESPONDE)}
</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Quer saber de um produto específico?</h2>
  <p>Cada página de produto traz indicações, modo de uso e cuidados.</p>
  <div class="acoes"><a class="btn azul" href="/produtos/">Ver os produtos</a><a class="btn linha-escura" href="/biblioteca-tecnica/">Biblioteca técnica</a></div>
</div></section>`;

// ---------- Onde encontrar: mapa do Brasil e busca por CEP ----------
const ondeEncontrar = () => `<section class="pg-topo"><div class="wrap">
  <p class="eyebrow verm">Onde encontrar</p>
  <h1>Onde tem DULAR perto de você?</h1>
  <p class="lead">Digite o seu CEP e veja no mapa a cidade mais próxima com DULAR. São ${numero(CIDADES.cidades)} cidades em ${CIDADES.estados} estados.</p>
</div></section>
<section class="onde"><div class="wrap onde-grade">
  <div class="onde-busca">
    <form class="cep-form" data-cep novalidate>
      <label for="cep-campo">Seu CEP</label>
      <div class="cep-linha"><input id="cep-campo" name="cep" type="text" inputmode="numeric" autocomplete="postal-code" placeholder="00000-000" maxlength="9" aria-describedby="cep-ajuda"><button class="btn azul" type="submit">Buscar</button></div>
      <p class="mini" id="cep-ajuda">O CEP serve só para localizar a sua região no mapa. Ele não fica guardado.</p>
    </form>
    <div class="cep-resultado" id="cep-resultado" role="status" aria-live="polite"></div>
    <details class="onde-cidade">
      <summary>Prefere buscar pelo nome da cidade?</summary>
      <label for="cidade-campo">Sua cidade</label>
      <input type="search" id="cidade-campo" placeholder="Ex.: Contagem" autocomplete="off" aria-describedby="cidade-resumo">
      <p id="cidade-resumo" role="status">Digite o nome da sua cidade.</p>
      <ul id="cidade-lista"></ul>
      <div class="onde-chips">${CIDADES.c.slice(0, 8).map((c) => `<button type="button" class="chip" data-cidade="${e(c[0])}">${e(c[0])}</button>`).join("")}</div>
    </details>
  </div>
  <div class="mapa-caixa mapa-br-caixa">
    <canvas class="mapa-br" data-brasil role="img" aria-label="Mapa do Brasil com os estados e as principais cidades onde a DULAR tem clientes"></canvas>
    <div class="mapa-ctrl" role="group" aria-label="Aproximar o mapa"><button type="button" class="chip" data-ver="br" aria-pressed="true">Brasil</button><button type="button" class="chip" data-ver="mg" aria-pressed="false">Minas Gerais</button></div>
    <p class="mapa-leg"><span><i></i>Fábrica, em Ribeirão das Neves</span><span><i class="p2"></i>Cidades com DULAR</span><span><i class="p3"></i>Estados atendidos</span></p>
  </div>
</div></section>
<section class="onde-uf"><div class="wrap">
  <div class="cab"><div><p class="eyebrow verm">Por estado</p><h2>Onde a DULAR chega.</h2><p>Minas Gerais concentra a maior parte dos clientes. A lista segue a ordem de presença.</p></div></div>
  <ul class="uf-lista">${CIDADES.uf.map((uf, k) => `<li${k ? "" : ' class="casa"'}><b>${uf}</b>${UF_NOME[uf] || uf}</li>`).join("")}</ul>
</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Quer vender DULAR na sua loja?</h2>
  <p>Pedido mínimo, tabela e prazo de entrega, direto com o comercial.</p>
  <div class="acoes"><a class="btn azul" href="/seja-distribuidor/">Quero revender</a><a class="btn linha-escura" href="/contato/">Contato e SAC</a></div>
</div></section>`;

// ---------- Produtos: seletor de linha e de produto, com a página completa logo abaixo ----------
const VARIANTES = JSON.parse(await readFile("data/variantes.json", "utf8"));
const DOCS = JSON.parse(await readFile("data/documentos.json", "utf8"));
const linhaDe = (p) => LINHAS.find((l) => l.nome === p.cat) || LINHAS[0];
const curto = (p) => p.emb.length ? p.emb.join(" · ") : p.versoes.length ? `${p.versoes.length} versões` : "Consulte o comercial";
const img = (f, alt, extra = "") => FOTOS[f] ? `<img src="/assets/img/${f}.webp" alt="${e(alt)}" width="${FOTOS[f][0]}" height="${FOTOS[f][1]}" loading="lazy" decoding="async"${extra}>` : "";
const fotoDe = (p) => FOTOS[p.slug] ? p.slug : ((VARIANTES[p.slug] || [])[0] || {}).f || "";
const rotVar = (v) => [v.v, v.emb].filter(Boolean).join(" · ");
const peso = (kb) => kb >= 1024 ? (kb / 1024).toFixed(1).replace(".", ",") + " MB" : kb + " KB";
// Grafismos da marca: anéis do sol nascendo, bolhas e o divisor de linha com ponto do manual.
const ANEIS = `<span class="g-aneis" aria-hidden="true"><i></i><i></i><i></i></span>`;
const BOLHAS = `<span class="g-bolhas" aria-hidden="true"><i data-px="0.05"></i><i data-px="-0.08"></i><i data-px="0.11"></i><i data-px="-0.05"></i></span>`;
const DIVISOR = `<span class="divisor" aria-hidden="true"></span>`;
const TRES = `<span class="linhas tres" aria-hidden="true"><i></i><i></i><i></i></span>`;

function explorador(produtos, atual = null) {
  const linhas = LINHAS.map((l, i) => ({ ...l, n: String(i + 1).padStart(2, "0"), itens: produtos.filter((p) => p.cat === l.nome) })).filter((l) => l.itens.length);
  const ativa = atual ? linhaDe(atual).id : linhas[0].id;
  const ambs = AMBIENTES.map((a) => ({ ...a, itens: a.itens.map((s) => produtos.find((p) => p.slug === s)).filter(Boolean) }));
  const pilula = (p, vt) => {
    const f = fotoDe(p), eh = atual && atual.slug === p.slug;
    return `<a class="exp-prod" href="/produtos/${e(p.slug)}/#explorador"${eh ? ' aria-current="page"' : ""}><span class="mini-f">${f ? img(f, "", vt && !eh ? ` style="view-transition-name:p-${p.slug}"` : "") : ""}</span><span class="tx"><b>${e(p.nome)}</b><small>${e(curto(p))}</small></span></a>`;
  };
  const item = (p, k, vt) => {
    const f = fotoDe(p);
    return `<a class="pr-item" href="/produtos/${e(p.slug)}/#explorador"><span class="pr-foto" data-px="${(k % 2 ? 0.04 : -0.04).toFixed(2)}">${f ? img(f, `${p.nome} DULAR`, vt ? ` style="view-transition-name:p-${p.slug}"` : "") : `<span class="sem">Foto em produção</span>`}</span><b>${e(p.nome)}</b><small>${e(curto(p))}</small><span class="seta" aria-hidden="true">Abrir a página</span></a>`;
  };
  const abas = `<div class="exp-linhas" data-grupo-modo="linha" role="group" aria-label="Linhas de produto">${linhas.map((l) => `<button type="button" class="exp-linha t-${l.cor}" data-linha="${l.id}" aria-pressed="${l.id === ativa}"><span class="n">${l.n}</span><b>${e(l.nome)}</b><small>${l.itens.length} ${l.itens.length === 1 ? "produto" : "produtos"}</small></button>`).join("")}</div>
  <div class="exp-linhas exp-ambs" data-grupo-modo="amb" role="group" aria-label="Ambientes da casa" hidden>${ambs.map((a) => `<button type="button" class="exp-linha t-areia" data-linha="amb-${a.id}" aria-pressed="false"><b>${e(a.nome)}</b><small>${e(a.frase)}</small></button>`).join("")}</div>`;
  const cab = `<div class="exp-cab">
    <div class="exp-modo" role="group" aria-label="Como navegar pelo catálogo"><button type="button" data-modo="linha" aria-pressed="true">Por linha</button><button type="button" data-modo="amb" aria-pressed="false">Por ambiente</button></div>
    <button type="button" class="exp-busca" data-abrir-busca>${ICONE.lupa}<span>Buscar produto</span></button>
  </div>`;
  if (atual) return `<section class="exp compacto" id="explorador" data-exp data-inicial="${ativa}"><div class="wrap">
  <div class="exp-topo-c"><p class="eyebrow verm">Catálogo DULAR</p><p class="exp-dica">Escolha a linha e o produto. A página completa abre logo abaixo.</p></div>
  ${cab}
  ${abas}
  <div class="exp-grupos">
    ${linhas.map((l) => `<div class="exp-produtos" data-de="${l.id}"${l.id === ativa ? "" : " hidden"}>${l.itens.map((p) => pilula(p, true)).join("")}</div>`).join("")}
    ${ambs.map((a) => `<div class="exp-produtos" data-de="amb-${a.id}" hidden>${a.itens.map((p) => pilula(p, false)).join("")}</div>`).join("")}
  </div>
</div></section>`;
  const palco = (id, cor, olho, nome, frase, itens, vt) => `<div class="exp-palco t-${cor}" id="${id}" data-de="${id}"${id === ativa ? "" : " hidden"}>
    ${ANEIS}${BOLHAS}
    <div class="wrap">
      <div class="exp-palco-tx"><p class="eyebrow">${e(olho)}</p><h2>${e(nome)}</h2><p>${e(frase)}</p>${DIVISOR}<p class="toque">Toque em um produto para abrir a página completa dele.</p></div>
      <div class="prateleira">${itens.map((p, k) => item(p, k, vt)).join("")}</div>
    </div>
  </div>`;
  return `<section class="exp grande" id="explorador" data-exp data-inicial="${ativa}"><div class="wrap">
  ${cab}
  ${abas}
</div>
<div class="exp-palcos">
  ${linhas.map((l) => palco(l.id, l.cor, `Linha ${l.n}`, l.nome, l.frase, l.itens, true)).join("")}
  ${ambs.map((a) => palco(`amb-${a.id}`, "areia", "Limpeza por ambiente", a.nome, a.frase, a.itens, false)).join("")}
</div></section>`;
}

function listaProdutos(produtos) {
  return `<section class="pg-topo exp-topo"><div class="wrap">
  <p class="eyebrow verm">Catálogo DULAR</p>
  <h1>Produtos para a casa inteira.</h1>
  <p class="lead">Escolha a linha e, depois, o produto. Cada um abre a sua página completa, com as embalagens, o modo de uso e os documentos.</p>
</div></section>
${explorador(produtos)}`;
}

function produto(p, produtos = []) {
  const l = linhaDe(p), vars = VARIANTES[p.slug] || [], docs = DOCS[p.slug] || [], amb = ambientesDe(p.slug), t = p.tec || {};
  const f0 = vars[0] ? vars[0].f : fotoDe(p);
  const principal = f0
    ? img(f0, `${p.nome} DULAR${vars[0] && rotVar(vars[0]) ? ", " + rotVar(vars[0]) : ""}`, ` fetchpriority="high" data-foto style="view-transition-name:p-${p.slug}"`).replace(' loading="lazy"', "")
    : `<span class="sem-foto"><b>${e(p.nome)}</b><small>Foto em produção</small></span>`;
  const minis = vars.length > 1 ? `<div class="pp-minis" role="group" aria-label="Embalagens e versões de ${e(p.nome)}">${vars.map((v, i) => `<button type="button" class="pp-mini" data-var="${v.f}" data-w="${FOTOS[v.f][0]}" data-h="${FOTOS[v.f][1]}" data-rot="${e(rotVar(v))}" aria-pressed="${i === 0}">${img(v.f, "")}<span>${e(rotVar(v))}</span></button>`).join("")}</div>` : "";
  const fatos = [["Categoria", p.tipo]];
  if (p.emb.length) fatos.push(["Embalagens", p.emb.join(", ")]);
  if (p.versoes.length) fatos.push(["Versões", p.versoes.join(", ")]);
  if (t.ativo) fatos.push(["Princípio ativo", t.ativo]);
  if (t.ph) fatos.push(["pH", t.ph]);
  if (t.aspecto) fatos.push(["Aspecto", t.aspecto]);
  if (t.cor) fatos.push(["Cor", t.cor]);
  if (t.odor) fatos.push(["Odor", t.odor]);
  if (t.validade) fatos.push(["Validade", `${t.validade} a partir da fabricação`]);
  if (p.reg && p.anvisa) fatos.push([`${p.reg} na Anvisa`, p.anvisa]);
  const grupos = [];
  for (const v of vars) { const k = v.v || ""; let g = grupos.find((x) => x.k === k); if (!g) grupos.push(g = { k, itens: [] }); g.itens.push(v); }
  const familia = vars.length > 1 ? `<section class="pp-familia"><div class="wrap">
  <div class="cab"><div><p class="eyebrow verm">Embalagens</p><h2>${grupos.length > 1 ? "Cada versão, em cada tamanho." : "Todos os tamanhos, lado a lado."}</h2></div></div>
  <div class="pp-grupos${grupos.length > 1 ? " varios" : ""}">${grupos.map((g) => `<div class="pp-grupo"${g.k ? ` role="group" aria-label="${e(g.k)}"` : ""}>${g.k ? `<h3>${e(g.k)}</h3>` : ""}<div class="pp-fila">${g.itens.map((v) => `<button type="button" class="pp-tam" data-var="${v.f}" data-sobe aria-label="Ver ${e(p.nome)} ${e(rotVar(v))} em destaque"><span class="im">${img(v.f, `${p.nome} DULAR ${rotVar(v)}`, ` style="--h:${FOTOS[v.f][1]}"`)}</span><b>${e(v.emb || v.v || "")}</b>${v.nota ? `<small>${e(v.nota)}</small>` : ""}</button>`).join("")}</div></div>`).join("")}</div>
  ${TRES}
</div></section>` : "";
  const grade = p.grade ? `<section class="pp-grade"><div class="wrap">
  <div class="cab"><div><p class="eyebrow verm">Tamanhos</p><h2>Capacidades e quantidades.</h2></div></div>
  <div class="tabela"><table><thead><tr><th scope="col">Capacidade</th><th scope="col">Linha</th><th scope="col">Quantidade por pacote</th></tr></thead><tbody>${p.grade.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
</div></section>` : "";
  const calc = p.dil ? `<div class="calc" data-calc data-ml="${p.dil.ml}" data-l="${p.dil.litros}" data-nome="${e(p.nome)}">
      <b>Calculadora de diluição</b>
      <p>Medida do rótulo para ${e(p.dil.uso)}: ${p.dil.ml} ml de produto para cada ${p.dil.litros} ${p.dil.litros === 1 ? "litro" : "litros"} de água.</p>
      <label>Quantos litros de água você vai usar? <input type="number" min="1" max="200" step="1" value="${p.dil.litros}" inputmode="numeric" data-calc-l></label>
      <output data-calc-r aria-live="polite">${p.dil.ml} ml de ${e(p.nome)}</output>
    </div>` : "";
  const uso = p.ind || p.uso ? `<section class="pp-uso"><div class="wrap pp-duas">
  ${p.ind ? `<div class="pp-bloco"><p class="eyebrow verm">Para que serve</p><h2>Indicações.</h2><p>${e(p.ind)}</p>${amb.length ? `<div class="notas">${amb.map((a) => `<span>${e(a.nome)}</span>`).join("")}</div>` : ""}</div>` : ""}
  ${p.uso ? `<div class="pp-bloco"><p class="eyebrow verm">Passo a passo</p><h2>Modo de uso.</h2><p>${e(p.uso)}</p>${calc}<p class="mini">Leia sempre as instruções do rótulo antes de usar.</p></div>` : ""}
</div></section>` : "";
  const cuidados = p.prec ? `<section class="pp-cuidados"><div class="wrap"><div class="pp-aviso"><p class="eyebrow">Cuidados</p><h2>Use com segurança.</h2><p>${e(p.prec)}</p></div></div></section>` : "";
  const documentos = `<section class="pp-docs"><img class="marca-dagua" src="/assets/logo.svg" alt="" width="151" height="88" loading="lazy" aria-hidden="true"><div class="wrap">
  <div class="cab"><div><p class="eyebrow verm">Documentos</p><h2>Ficha de segurança e ficha técnica.</h2>${p.reg && p.anvisa ? `<p>${e(p.reg)} na Anvisa: ${e(p.anvisa)}.</p>` : ""}</div></div>
  <p class="nota" data-so-previa hidden style="margin-bottom:14px">Na prévia os PDFs não baixam. O download fica ativo no site publicado.</p>
  ${docs.length ? `<ul class="pp-lista-docs">${docs.map((d) => `<li class="doc"><span><b>${e(d.titulo)}</b><small>PDF · ${peso(d.kb)}</small></span><a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc>Baixar PDF</a></li>`).join("")}</ul>` : `<p class="nota">Os documentos deste produto são enviados sob consulta. <a href="/contato/">Peça pelo formulário de contato</a>.</p>`}
</div></section>`;
  const video = existsSync(`assets/video/${p.slug}.mp4`)
    ? `<section class="video-produto"><div class="wrap"><p class="eyebrow verm">Veja em ação</p><h2>${e(p.nome)} em vídeo.</h2><video controls playsinline preload="metadata"${existsSync(`assets/video/${p.slug}.jpg`) ? ` poster="/assets/video/${p.slug}.jpg"` : ""}><source src="/assets/video/${p.slug}.mp4" type="video/mp4"></video></div></section>`
    : `<section class="video-produto" data-so-previa hidden><div class="wrap"><p class="eyebrow verm">Veja em ação</p><h2>${e(p.nome)} em vídeo.</h2><div class="video-vaga"><span>▶</span><p>Espaço reservado para o vídeo do produto. Este bloco só aparece na prévia e some do site enquanto não houver vídeo.</p></div></div></section>`;
  return `${explorador(produtos, p)}
<div class="sub-barra" data-sub><div class="wrap"><b>${e(p.nome)}</b><span>${e(p.cat)}</span><button type="button" class="btn vazado" data-ir="explorador">Trocar produto</button><a class="btn cheio" href="/seja-distribuidor/">Quero revender</a></div></div>
<section class="pp-capa t-${l.cor}">
  <div class="pp-capa-grade">
    <div class="pp-cab"><p class="eyebrow">${e(p.cat)}</p><h1>${e(p.nome)}</h1></div>
    <div class="pp-palco" data-tilt>${ANEIS}${BOLHAS}<span class="pp-arco" aria-hidden="true"></span><div class="pp-foto" data-px="-0.04">${principal}</div><p class="pp-legenda" data-legenda>${vars[0] && rotVar(vars[0]) ? e(rotVar(vars[0])) : ""}</p>${minis}</div>
    <div class="pp-tx">
      ${p.desc ? `<p class="pp-lead">${e(p.desc)}</p>` : ""}
      ${p.selos ? `<ul class="pp-selos" aria-label="Destaques do rótulo">${p.selos.map((s) => `<li>${e(s)}</li>`).join("")}</ul>` : ""}
      ${p.rodape ? `<p class="pp-rodape">${e(p.rodape)}</p>` : ""}
      <div class="acoes"><a class="btn pp-b1" href="/onde-encontrar/">Onde encontrar</a><a class="btn pp-b2" href="/seja-distribuidor/">Quero revender</a></div>
    </div>
  </div>
  <svg class="pp-onda" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46c180-34 380-44 600-22s420 54 620 40 160-30 220-40v56H0z"/></svg>
</section>
<section class="pp-fatos"><div class="wrap">
  <div class="cab"><div><p class="eyebrow verm">Ficha rápida</p><h2>${e(p.nome)} em detalhes.</h2></div></div>
  <dl class="pp-grade-fatos">${fatos.map(([a, b]) => `<div><dt>${e(a)}</dt><dd>${e(b)}</dd></div>`).join("")}</dl>
</div></section>
${familia}${grade}${uso}${cuidados}${documentos}${video}
<section class="pp-fim t-${l.cor}"><div class="wrap">
  <h2>Quer ${e(p.nome)} DULAR?</h2>
  <div class="pp-fim-grade">
    <a class="pp-fim-cartao" href="/onde-encontrar/"><span class="eyebrow">Para a sua casa</span><b>Veja onde encontrar</b><small>Busque pelo seu CEP.</small></a>
    <a class="pp-fim-cartao" href="/seja-distribuidor/"><span class="eyebrow">Para o seu negócio</span><b>Peça uma cotação</b><small>Pedido mínimo, tabela e prazo.</small></a>
  </div>
  <button type="button" class="btn pp-voltar" data-ir="explorador">Escolher outro produto</button>
</div></section>`;
}

function biblioteca(produtos) {
  const de = (p, tipo) => (DOCS[p.slug] || []).filter((d) => d.tipo === tipo);
  const linhas = produtos.filter((p) => p.fds || (DOCS[p.slug] || []).length).map((p) => {
    const fds = de(p, "FDS"), ft = de(p, "Ficha técnica");
    const versao = (d) => d.titulo.includes("(") ? d.titulo.slice(d.titulo.indexOf("(") + 1, -1) : "Ficha";
    return `<tr data-busca="${e((p.nome + " " + p.fds + " " + p.anvisa).toLowerCase())}">
    <td><a href="/produtos/${e(p.slug)}/">${e(p.nome)}</a></td>
    <td>${fds.length ? fds.map((d) => `<a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc aria-label="Baixar a ${e(p.fds)} de ${e(p.nome)} em PDF">${e(p.fds)} · PDF</a>`).join(" ") : e(p.fds || "Sob consulta")}</td>
    <td>${ft.length ? ft.map((d) => `<a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc aria-label="Baixar a ficha técnica de ${e(p.nome)}${versao(d) === "Ficha" ? "" : " " + e(versao(d))} em PDF">${e(versao(d))} · PDF</a>`).join(" ") : "Sob consulta"}</td>
    <td>${e(p.reg && p.anvisa ? p.reg + " " + p.anvisa : p.reg || "Sob consulta")}</td></tr>`;
  });
  return `<section><div class="wrap">
  <div class="cab"><div><h1>Biblioteca técnica</h1><p>Fichas com Dados de Segurança (FDS), fichas técnicas e situação na Anvisa de cada produto, para compradores, fiscais e processos de licitação.</p></div>
  <input type="search" class="busca" id="busca-doc" placeholder="Buscar por produto ou código" aria-label="Buscar documento"></div>
  <div class="tabela"><table><thead><tr><th scope="col">Produto</th><th scope="col">FDS</th><th scope="col">Ficha técnica</th><th scope="col">Anvisa</th></tr></thead><tbody id="linhas-doc">${linhas.join("")}</tbody></table></div>
  <p class="nota" data-so-previa hidden style="margin-top:16px">Na prévia os PDFs não baixam. O download fica ativo no site publicado.</p>
  <p class="nota" style="margin-top:16px">Precisa de outro documento? <a href="/contato/">Peça pelo formulário de contato</a> e informe o produto.</p>
</div></section>`;
}

const sobre = () => `<section class="pg-topo historia-topo"><span class="fantasma" data-px="0.2" aria-hidden="true">1988</span><div class="wrap">
  <p class="eyebrow verm">Nossa História</p>
  <h1>Desde 1988 na casa dos mineiros.</h1>
  <p class="lead">A DULAR nasceu em Minas Gerais e, há mais de 35 anos, fabrica produtos de limpeza para o dia a dia das famílias e do comércio da região.</p>
</div></section>
<section class="historia"><div class="wrap">
  <div class="marcos">
    <div data-rev><span>1988</span><h2 class="so-leitor">A trajetória da DULAR</h2><h3>O começo</h3><p>A DULAR começa a fabricar produtos de limpeza em Minas Gerais.</p></div>
    <div data-rev><span>Hoje</span><h3>Estrutura própria</h3><p>Fábrica, centro de distribuição e frota reunidos em Ribeirão das Neves, na Grande Belo Horizonte.</p></div>
    <div data-rev><span>MG e ES</span><h3>Onde estamos</h3><p>Produtos nas redes de supermercado, no atacado e no atacarejo de Minas Gerais e do Espírito Santo.</p></div>
  </div>
</div></section>
<section class="simbolo"><div class="wrap duas" style="align-items:center">
  <div class="simbolo-logo" data-rev><img src="/assets/logo.svg" alt="Logotipo da DULAR: a casinha vermelha com o sol nascendo" width="420" height="244" loading="lazy"></div>
  <div class="texto" data-rev>
    <p class="eyebrow verm">O nosso símbolo</p>
    <h2>Uma casa e um sol nascendo.</h2>
    <p>A casinha vermelha no lugar da letra A é o lar que a gente ajuda a cuidar. O sol que nasce atrás dela é a rotina de todo dia: a casa limpa, pronta para receber quem se ama.</p>
    <p>As três cores da marca aparecem em tudo o que a DULAR faz: o azul da confiança, o vermelho do lar e o amarelo do sol.</p>
  </div>
</div></section>
<section class="mvv"><div class="wrap">
  <div class="mvv-grade">
    <div class="mvv-card azul" data-rev><p class="eyebrow">Missão</p><p>Fabricar e entregar produtos de limpeza de qualidade, a preço justo, para as casas e o comércio de Minas Gerais e do Espírito Santo.</p></div>
    <div class="mvv-card sol" data-rev><p class="eyebrow">Visão</p><p>Ser a marca mineira de limpeza mais lembrada e recomendada por quem cuida da casa e por quem abastece o varejo.</p></div>
  </div>
  <div class="cab" style="margin-top:56px" data-rev><div><p class="eyebrow verm">Valores</p><h2>O que guia a DULAR.</h2></div></div>
  <div class="valores">
    <div data-rev><h3>Tradição</h3><p>Mais de 35 anos de história e confiança construída.</p></div>
    <div data-rev><h3>Cuidado com o lar</h3><p>A casa limpa como gesto de carinho com quem se ama.</p></div>
    <div data-rev><h3>Proximidade</h3><p>Jeito simples, próximo e de confiança de atender.</p></div>
    <div data-rev><h3>Qualidade comprovada</h3><p>Só afirmamos o que foi testado e documentado.</p></div>
    <div data-rev><h3>Compromisso com a entrega</h3><p>Produzir bem e entregar no prazo combinado.</p></div>
  </div>
</div></section>
<section class="qualidade"><div class="wrap duas">
  <div class="texto" data-rev>
    <p class="eyebrow verm">Qualidade</p>
    <h2>Responsabilidade técnica em cada produto.</h2>
    <p>Todos os produtos têm Ficha com Dados de Segurança, e os saneantes são notificados ou registrados na Anvisa. A responsabilidade técnica é de químico registrado no CRQ-MG.</p>
    <p>Os documentos ficam abertos para consulta na <a href="/biblioteca-tecnica/">biblioteca técnica</a>.</p>
  </div>
  <div class="ficha" data-rev><h3>A empresa em resumo</h3>${dl([["Fundação", "1988"], ["Sede", "Ribeirão das Neves, MG"], ["Atendimento", "Minas Gerais e Espírito Santo"], ["Estrutura", "Fábrica, centro de distribuição e frota próprios"], ["Razão social", "LS Produtos de Limpeza Ltda"]])}</div>
</div></section>
<section class="video-produto" data-so-previa hidden><div class="wrap"><p class="eyebrow verm">Gente DULAR</p><h2>Quem faz a DULAR todos os dias.</h2>${vaga("Gente DULAR.", "Espaço reservado para os retratos e as histórias da equipe, que entram depois da gravação de 18/12. Este bloco só aparece na prévia.")}</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Quer fazer parte dessa história?</h2>
  <p>Revenda os produtos DULAR ou venha trabalhar com a gente.</p>
  <div class="acoes"><a class="btn azul" href="/seja-distribuidor/">Seja distribuidor</a><a class="btn linha-escura" href="/trabalhe-conosco/">Trabalhe Conosco</a></div>
</div></section>`;

const trabalhe = () => `<section class="pg-topo"><div class="wrap">
  <p class="eyebrow verm">Trabalhe Conosco</p>
  <h1>Venha cuidar da casa de muita gente.</h1>
  <p class="lead">A DULAR é uma indústria mineira com fábrica, centro de distribuição e frota próprios. Se você quer crescer com a gente, envie o seu currículo.</p>
</div></section>
<section><div class="wrap duas">
  <div class="texto">
    <h2>Áreas da empresa</h2>
    <div class="areas"><span>Produção</span><span>Qualidade</span><span>Logística e entrega</span><span>Comercial</span><span>Administrativo</span></div>
    <h2>Como funciona</h2>
    <ol class="lista-passos"><li>Você preenche o formulário e envia o seu currículo.</li><li>O seu cadastro fica guardado por até 12 meses.</li><li>Quando surgir uma vaga com o seu perfil, a DULAR entra em contato.</li></ol>
    <p class="mini">O currículo pode ser um arquivo PDF, DOC ou DOCX de até 5 MB, ou um link do Google Drive. Os seus dados são usados só para processos seletivos, conforme a <a href="/privacidade/">política de privacidade</a>.</p>
  </div>
  ${formulario("candidaturas", [
    campo("t-nome", "Nome completo", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
    campo("t-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
    campo("t-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
    campo("t-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
    campo("t-uf", "Estado", { nome: "uf", opcoes: UFS }),
    campo("t-area", "Área de interesse", { nome: "area", obrigatorio: true, opcoes: ["Produção", "Qualidade", "Logística e entrega", "Comercial", "Administrativo", "Outra"] }),
    `<fieldset class="campo inteiro curriculo"><legend>Currículo</legend>
      <div class="campo"><label for="t-arquivo">Arquivo em PDF, DOC ou DOCX, até 5 MB</label><input id="t-arquivo" name="arquivo" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></div>
      <div class="campo"><label for="t-link">Ou cole o link do currículo no Google Drive</label><input id="t-link" name="curriculo_link" type="url" inputmode="url" maxlength="300" placeholder="https://drive.google.com/..." autocomplete="off"></div>
      <p class="mini">Envie o arquivo ou o link. Um dos dois é obrigatório.</p>
    </fieldset>`,
    campo("t-msg", "Resumo da sua experiência", { nome: "mensagem", tipo: "area", inteiro: true, max: 3000 }),
  ], "Enviar cadastro", " data-curriculo")}
</div></section>`;

const contato = (produtos) => `<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <h1>Fale com a DULAR</h1>
    <p>Escolha o motivo do contato e preencha o formulário. A mensagem chega direto à equipe responsável.</p>
    <p>Para dúvida ou reclamação sobre um produto, tenha a embalagem em mãos: o lote e a validade ficam impressos nela e ajudam a equipe a responder mais rápido.</p>
    <p class="mini">Em caso de ingestão ou contato do produto com os olhos, siga as orientações do rótulo e procure atendimento médico levando a embalagem.</p>
    <div class="ficha"><dl><dt>SAC</dt><dd>${FONES.map(([n, t]) => `<a href="tel:${t}">${n}</a>`).join(" e ")}</dd>${WHATS ? `<dt>WhatsApp</dt><dd><a href="https://wa.me/${WHATS}" rel="noopener">${WHATS_FMT}</a></dd>` : ""}<dt>E-mail</dt><dd><a href="mailto:sac@dularlimpeza.com.br">sac@dularlimpeza.com.br</a></dd><dt>Instagram</dt><dd><a href="https://www.instagram.com/dularlimpeza/" rel="noopener">@dularlimpeza</a></dd></dl></div>
  </div>
  ${formulario("contatos", [
    campo("c-motivo", "Motivo do contato", { nome: "motivo", obrigatorio: true, opcoes: ["Comprar para minha casa", "Mercado ou varejo", "Distribuidor ou licitação", "SAC", "Trabalhe conosco", "Outro"] }),
    campo("c-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
    campo("c-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
    campo("c-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
    campo("c-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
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
    campo("d-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
    campo("d-empresa", "Empresa", { nome: "empresa", obrigatorio: true, auto: "organization" }),
    campo("d-cnpj", "CNPJ", { nome: "cnpj", max: 20 }),
    campo("d-perfil", "Perfil do negócio", { nome: "perfil", obrigatorio: true, opcoes: ["Distribuidor", "Atacadista", "Atacarejo", "Rede de supermercados", "Mercado ou loja", "Representante comercial"] }),
    campo("d-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
    campo("d-uf", "Estado", { nome: "uf", obrigatorio: true, opcoes: UFS }),
    campo("d-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
    campo("d-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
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
<li><b style="font-weight:500">Trabalhe Conosco:</b> nome, e-mail, telefone, cidade, estado, área de interesse e o currículo, enviado em arquivo ou por link, para processos seletivos. O cadastro fica guardado por até 12 meses.</li>
<li><b style="font-weight:500">Onde encontrar:</b> o CEP digitado serve só para localizar a sua região no mapa. Ele é consultado em um serviço público de CEP e não fica guardado pela DULAR.</li>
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
BUSCA = produtos.map((p) => [p.slug, p.nome, p.cat, FOTOS[p.slug] ? 1 : 0]);
const semRede = REDES.filter((r) => !r.url).map((r) => r.nome);
if (semRede.length) console.log(`Redes sem endereço confirmado (ícone sem link): ${semRede.join(", ")}`);
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("assets", path.join(OUT, "assets"), { recursive: true });

const organizacao = {
  "@context": "https://schema.org", "@type": "Organization", name: "DULAR Produtos de Limpeza", legalName: "LS Produtos de Limpeza Ltda",
  url: SITE_URL, foundingDate: "1988", email: "sac@dularlimpeza.com.br", telephone: "+55-31-3627-8199",
  address: { "@type": "PostalAddress", streetAddress: "Rodovia BR-040, km 505 ao 509, Vale das Acácias", postalCode: "33830-123", addressLocality: "Ribeirão das Neves", addressRegion: "MG", addressCountry: "BR" },
};
const paginas = [
  ["/", { titulo: "DULAR Produtos de Limpeza | Indústria mineira desde 1988", descricao: "Fábrica, centro de distribuição e frota próprios em Ribeirão das Neves. Produtos de limpeza para o varejo e os lares de Minas Gerais e do Espírito Santo.", corpo: (process.env.HOME_OPCAO === "a" ? inicio : process.env.HOME_OPCAO === "b" ? inicioB : inicioC)(produtos), nav: "inicio", schema: organizacao }],
  ["/produtos/", { titulo: "Produtos | DULAR Produtos de Limpeza", descricao: "Catálogo DULAR: água sanitária, desinfetante, amaciante, lava roupas, detergente, limpa alumínio e mais, com embalagens e documentos técnicos.", corpo: listaProdutos(produtos), nav: "produtos" }],
  ["/biblioteca-tecnica/", { titulo: "Biblioteca técnica | DULAR", descricao: "Fichas com Dados de Segurança (FDS), fichas técnicas e situação na Anvisa dos produtos DULAR.", corpo: biblioteca(produtos), nav: "biblioteca" }],
  ["/nossa-historia/", { titulo: "Nossa História | DULAR desde 1988", descricao: "A DULAR fabrica produtos de limpeza em Minas Gerais desde 1988, com fábrica, centro de distribuição e frota próprios.", corpo: sobre(), nav: "sobre" }],
  ["/trabalhe-conosco/", { titulo: "Trabalhe Conosco | DULAR", descricao: "Cadastre o seu contato para as vagas da DULAR em produção, qualidade, logística, comercial e administrativo.", corpo: trabalhe(), nav: "trabalhe" }],
  ["/onde-encontrar/", { titulo: "Onde encontrar | DULAR", descricao: `A DULAR tem clientes em ${numero(CIDADES.cidades)} cidades de ${CIDADES.estados} estados. Veja se tem DULAR na sua cidade.`, corpo: ondeEncontrar(), nav: "onde" }],
  ["/dular-responde/", { titulo: "Dular Responde | Dúvidas sobre o uso de produtos de limpeza", descricao: "Respostas sobre o uso seguro dos produtos de limpeza DULAR, tiradas dos rótulos e das fichas de segurança.", corpo: responde(), schema: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: RESPONDE.map(([q, r]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: r } })) } }],
  ["/contato/", { titulo: "Contato e SAC | DULAR", descricao: "Fale com a DULAR: SAC, comercial, varejo e distribuidores. Telefones (31) 3627-8199 e 3627-7958.", corpo: contato(produtos), nav: "contato" }],
  ["/seja-distribuidor/", { titulo: "Seja distribuidor DULAR | Atacado e atacarejo em MG e ES", descricao: "Receba pedido mínimo, tabela e prazo de entrega da DULAR para a sua região. Indústria mineira com fábrica e frota próprias.", corpo: parceiro(), nav: "parceiro" }],
  ["/representante/", { titulo: "Área do representante | DULAR", descricao: "Portal do representante comercial DULAR, com tabelas, materiais de campanha e documentos. Em preparação.", corpo: representante(), nav: "representante" }],
  ["/privacidade/", { titulo: "Privacidade e cookies | DULAR", descricao: "Como a DULAR trata os dados enviados pelo site e como o site usa cookies, de acordo com a LGPD.", corpo: privacidade() }],
  ["/termos/", { titulo: "Termos de uso | DULAR", descricao: "Termos de uso do site da DULAR Produtos de Limpeza.", corpo: termos() }],
];
for (const p of produtos) {
  paginas.push([`/produtos/${p.slug}/`, {
    titulo: `${p.nome} | DULAR Produtos de Limpeza`,
    descricao: (() => { const d = [p.desc, p.emb.length ? `Embalagens: ${p.emb.join(", ")}.` : "", p.ind].filter(Boolean).join(" "); return d.length > 158 ? d.slice(0, 155).replace(/\s+\S*$/, "") + "…" : d || `${p.nome} DULAR: ${p.tipo}.`; })(),
    corpo: produto(p, produtos), nav: "produtos",
    schema: { "@context": "https://schema.org", "@type": "Product", name: `${p.nome} DULAR`, category: p.tipo, brand: { "@type": "Brand", name: "DULAR" }, ...(p.desc || p.ind ? { description: p.desc || p.ind } : {}), url: `${SITE_URL}/produtos/${p.slug}/`, ...(fotoDe(p) ? { image: `${SITE_URL}/assets/img/${fotoDe(p)}.webp` } : {}) },
  }]);
}
for (const [caminho, dados] of paginas) await escrever(caminho, pagina({ caminho, ...dados }));
await escrever("404.html", pagina({ caminho: "/404.html", titulo: "Página não encontrada | DULAR", descricao: "Página não encontrada.", corpo: simples("Não encontramos esta página", ["O endereço pode ter mudado ou sido digitado de outro jeito.", 'Volte ao <a href="/">início</a>, veja os <a href="/produtos/">produtos</a> ou <a href="/contato/">fale com a DULAR</a>.']) }));
await escrever("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginas.filter(([c]) => c !== "/representante/").map(([c]) => `  <url><loc>${e(SITE_URL + c)}</loc></url>`).join("\n")}\n</urlset>\n`);
await escrever("robots.txt", `User-agent: *\nAllow: /\nDisallow: /representante/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Site gerado em ${OUT}/ com ${paginas.length + 1} páginas.`);
