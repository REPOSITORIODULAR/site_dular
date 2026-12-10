// Gerador do site DULAR. Sem dependências: `node build.mjs` cria a pasta dist/.
// Os produtos vêm do Supabase (só os publicados); se a rede falhar, usa data/produtos.json.
import { mkdir, writeFile, readFile, cp, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";

const SITE_URL = (process.env.SITE_URL || "https://www.dularlimpeza.com.br").replace(/\/$/, "");
const SUPABASE_URL = process.env.SUPABASE_URL || "https://iamtbvyerhnkvgitqwqh.supabase.co";
// Chave publicável: feita para ficar no navegador. O acesso é limitado pelas regras do banco.
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_0pXl9dWwJWsyRvvqQa1mIQ_DzBRpwnz";
const OUT = process.env.OUT || "dist";
// PREVIA=1 gera a versão de aprovação: só ela leva os espaços reservados (vídeos, Gente DULAR) e todos os scripts em todas as telas.
const PREVIA = process.env.PREVIA === "1";
const soPrevia = (html) => (PREVIA ? html : "");
// Arquivos de terceiros que a geração tenta trazer para dentro do site quando há rede (ver "Terceiros" no fim do arquivo).
const GEO_URL = process.env.GEO_URL || "https://cdnjs.cloudflare.com/ajax/libs/datamaps/0.5.9/datamaps.bra.min.js";
const FONTES_URL = process.env.FONTES_URL || "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500&display=swap";
let FRAUNCES = null; // { principal } quando a fonte dos títulos é servida pelo próprio site
let GEO = { local: false, sri: "" };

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
const foto = (slug, nome, extra = "") => FOTOS[slug] ? `<img src="/assets/img/${slug}.webp" alt="${nome ? e(nome) + " DULAR" : ""}" width="${FOTOS[slug][0]}" height="${FOTOS[slug][1]}" loading="lazy" decoding="async"${extra}>` : "";
const UFS = ["MG", "ES", "AC", "AL", "AP", "AM", "BA", "CE", "DF", "GO", "MA", "MT", "MS", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

const e = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

// O slug vira nome de pasta e parte de endereços: só letras minúsculas, números e hífen.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const conferirSlugs = (lista) => { for (const p of lista) if (!SLUG.test(p.slug || "")) throw new Error(`slug de produto inválido: ${JSON.stringify(p.slug)}`); return lista; };
async function carregarProdutos() {
  const local = conferirSlugs(JSON.parse(await readFile("data/produtos.json", "utf8")));
  try {
    const sel = "slug,nome,categoria,versoes,embalagens,anvisa_numero,anvisa_tipo,descricao,indicacoes,modo_uso,precaucoes,ordem,documentos(tipo,codigo)";
    const r = await fetch(`${SUPABASE_URL}/rest/v1/produtos?select=${sel}&publicado=eq.true&order=ordem`, {
      headers: { apikey: SUPABASE_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const linhas = await r.json();
    if (!Array.isArray(linhas) || !linhas.length) throw new Error("sem produtos");
    console.log(`Produtos lidos do Supabase: ${linhas.length}`);
    return conferirSlugs(linhas).map((p) => {
      const antigo = local.find((x) => x.slug === p.slug) || {};
      const fds = (p.documentos || []).find((d) => d.tipo === "FDS");
      return {
        slug: p.slug, nome: p.nome, tipo: antigo.tipo || p.categoria || "", cat: antigo.cat || CATEGORIAS[p.categoria] || "Outros",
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
let CATALOGO = [];
const FILME = existsSync("assets/video/institucional.mp4");
// Pontos de venda aprovados pela DULAR para aparecer na busca por CEP: [nome, bairro, cidade, UF]. Vazio enquanto a lista não for aprovada.
const LOJAS = existsSync("data/lojas.json") ? JSON.parse(await readFile("data/lojas.json", "utf8")) : [];
function pagina({ caminho, titulo, descricao, corpo, nav = "", schema = null, lp = false, robots = "", scripts = [], trilha = null, portal = false }) {
  const url = SITE_URL + caminho;
  const indexavel = !robots.includes("noindex");
  const estruturados = [].concat(schema || [], trilha ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Início", "/"], ...trilha].map(([nome, c], k) => ({ "@type": "ListItem", position: k + 1, name: nome, item: SITE_URL + c })) }] : []);
  const item = (href, rotulo, chave, cls = "") =>
    `<a href="${href}"${cls ? ` class="${cls}"` : ""}${nav === chave ? ' aria-current="page"' : ""}>${rotulo}</a>`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(titulo)}</title>
<meta name="description" content="${e(descricao)}">
${robots ? `<meta name="robots" content="${robots}">` : ""}${indexavel ? `<link rel="canonical" href="${e(url)}">` : ""}
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="DULAR Produtos de Limpeza">
<meta property="og:title" content="${e(titulo)}">
<meta property="og:description" content="${e(descricao)}">
${indexavel ? `<meta property="og:url" content="${e(url)}">` : ""}
<meta property="og:image" content="${SITE_URL}/assets/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${["700", "300", "400", "500"].map((w) => `<link rel="preload" href="/assets/fontes/poppins-${w}.woff" as="font" type="font/woff" crossorigin>`).join("\n")}
${FRAUNCES
    ? (caminho === "/" || lp || portal ? "" : `<link rel="preload" href="/assets/fontes/${FRAUNCES.principal}" as="font" type="font/woff2" crossorigin>`)
    : portal ? "" : `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${e(FONTES_URL)}" rel="stylesheet">`}
<link rel="stylesheet" href="/assets/site.css">${portal || PREVIA ? '\n<link rel="stylesheet" href="/assets/portal.css">' : ""}
<meta name="theme-color" content="${portal ? "#072C78" : "#0A3FA8"}">
${portal ? "" : `<script>(function(d){var m=window.matchMedia,c=m("(prefers-reduced-motion: reduce)").matches,f=m("(hover: hover) and (pointer: fine)").matches,w=window.innerWidth;d.className="js"+(c?"":" cenas");d.setAttribute("data-formato",w<700?"celular":(w<1100||!f||window.innerHeight<600)?"tablet":"computador");})(document.documentElement);</script>`}
${estruturados.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join("\n")}
</head>
<body${lp ? ' class="lp"' : portal ? ' class="portal-pg"' : ""}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${portal ? "" : `<div class="cookies" id="cookies" role="dialog" aria-label="Aviso de cookies" hidden>
  <span><b style="font-weight:500">Sua privacidade importa.</b> Usamos recursos essenciais para o site funcionar e, com o seu consentimento, cookies de análise para medir as visitas e melhorar a sua experiência. Saiba mais na <a href="/privacidade/">política de privacidade</a>.</span>
  <div class="acoes">
    <button class="btn azul" type="button" data-cookie="todos">Aceitar todos</button>
    <button class="btn linha" type="button" data-cookie="essenciais">Só os essenciais</button>
  </div>
</div>
<div class="progresso" aria-hidden="true"><i></i><i></i><i></i></div>
<header class="topo"${lp ? " hidden" : ""}>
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
</header>`}
${lp ? `<!--lp:antes-->${lp.antes}<!--/lp:antes-->\n` : ""}<main id="conteudo">
${corpo}
</main>
${lp ? `<!--lp:depois-->${lp.depois}<!--/lp:depois-->` : ""}
${lp || portal ? "" : `<footer class="rodape">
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
    <span>LS Produtos de Limpeza Ltda, CNPJ 34.807.607/0001-08. Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG, CEP 33.830-123.</span>
    <span class="rodape-legal"><a href="/privacidade/">Privacidade e cookies</a> <a href="/termos/">Termos de uso</a></span>
  </div>
  <div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>
</footer>`}
${portal ? "" : `<div class="busca-tela" id="busca" role="dialog" aria-modal="true" aria-label="Buscar produtos" hidden>
  <div class="busca-caixa"><div class="busca-linha">${ICONE.lupa}<input type="search" id="busca-campo" placeholder="O que você procura?" aria-label="Buscar produtos" autocomplete="off"><button type="button" class="busca-fechar" aria-label="Fechar a busca">✕</button></div><ul id="busca-lista"></ul></div>
</div>`}
${lp || portal ? "" : `<nav class="barra-m" aria-label="Atalhos">
  <a href="/"${nav === "inicio" ? ' aria-current="page"' : ""}>${ICONE.inicio}<span>Início</span></a>
  <a href="/produtos/"${nav === "produtos" ? ' aria-current="page"' : ""}>${ICONE.produtos}<span>Produtos</span></a>
  <a href="/onde-encontrar/"${nav === "onde" ? ' aria-current="page"' : ""}>${ICONE.onde}<span>Onde achar</span></a>
  <a href="/contato/"${nav === "contato" ? ' aria-current="page"' : ""}>${ICONE.loja}<span>Contato</span></a>
  ${WHATS ? `<a href="https://wa.me/${WHATS}" rel="noopener">${ICONE.conversa}<span>WhatsApp</span></a>` : `<a href="/contato/"${nav === "contato" ? ' aria-current="page"' : ""}>${ICONE.conversa}<span>Contato</span></a>`}
</nav>`}
${WHATS && !portal ? `<a class="zap" href="https://wa.me/${WHATS}" rel="noopener" aria-label="Falar com a DULAR no WhatsApp">${ICONE.conversa}<span>WhatsApp</span></a>` : ""}

<script type="application/json" id="dular-cfg">${json(portal && !PREVIA ? { url: SUPABASE_URL, chave: SUPABASE_KEY } : { url: SUPABASE_URL, chave: SUPABASE_KEY, produtos: BUSCA, whats: WHATS, fone: FONES[0], lojas: LOJAS, geo: existsSync("assets/brasil.json"), geoLocal: GEO.local, geoSri: GEO.sri, ...(PREVIA ? { catalogo: CATALOGO } : {}) })}</script>
${portal && !PREVIA ? "" : `<script src="/assets/site.js" defer></script>
<script src="/assets/imersao.js" defer></script>`}
${(PREVIA ? ["produtos", "mapa", "portal-demo", "portal", "portal-telas"] : scripts).map((nome) => `<script src="/assets/${nome}.js" defer></script>`).join("\n")}
</body>
</html>
`;
}

const faq = (itens) => `<div class="faq">${itens.map(([q, r]) => `<details><summary>${q}</summary><p>${r}</p></details>`).join("")}</div>`;
const dl = (linhas) => `<dl>${linhas.map(([a, b]) => `<dt>${e(a)}</dt><dd>${e(b)}</dd>`).join("")}</dl>`;
const campo = (id, rotulo, { tipo = "text", nome = id, obrigatorio = false, inteiro = false, opcoes = null, max = 160, auto = "off" } = {}) => {
  const req = obrigatorio ? " required" : "";
  let controle;
  if (opcoes) controle = `<select id="${id}" name="${nome}"${auto !== "off" ? ` autocomplete="${auto}"` : ""}${req}>${obrigatorio ? '<option value="" disabled selected>Selecione</option>' : '<option value="">Selecione</option>'}${opcoes.map((o) => `<option>${e(o)}</option>`).join("")}</select>`;
  else if (tipo === "area") controle = `<textarea id="${id}" name="${nome}" maxlength="${max}"${req}></textarea>`;
  else controle = `<input id="${id}" name="${nome}" type="${tipo}" maxlength="${max}" autocomplete="${auto}"${tipo === "tel" ? ' inputmode="tel"' : ""}${req}>`;
  return `<div class="campo${inteiro ? " inteiro" : ""}"><label for="${id}">${e(rotulo)}${obrigatorio ? "" : " (opcional)"}</label>${controle}</div>`;
};
const formulario = (tabela, campos, botao, extra = "") => `<form class="ficha" data-tabela="${tabela}"${extra} novalidate>
  <div class="campos">${campos.join("")}</div>
  <div class="pote" aria-hidden="true"><label for="${tabela}-x">Não preencha</label><input id="${tabela}-x" name="dular_x" tabindex="-1" autocomplete="off"></div>
  <label class="aceite"><input type="checkbox" name="consentimento" required> <span>Concordo com o uso dos meus dados para o retorno deste contato, conforme a <a href="/privacidade/">política de privacidade</a>.</span></label>
  <div><button class="btn azul" type="submit">${e(botao)}</button></div>
  <p class="status" role="status"></p>
</form>`;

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
const redes = () => `<div class="redes">${REDES.filter((r) => r.url || PREVIA).map((r) => r.url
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
// "1 L, 2 L e 5 L"
const lista = (itens) => itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}` : itens.join("");
const UF_NOME = { MG: "Minas Gerais", SP: "São Paulo", PR: "Paraná", ES: "Espírito Santo", SC: "Santa Catarina", RS: "Rio Grande do Sul", RJ: "Rio de Janeiro", BA: "Bahia", GO: "Goiás", RN: "Rio Grande do Norte", DF: "Distrito Federal", PE: "Pernambuco", TO: "Tocantins", PA: "Pará", CE: "Ceará", MS: "Mato Grosso do Sul" };
const vaga = (titulo, texto) => `<div class="video-vaga"><span>▶</span><p><b>${titulo}</b> ${texto}</p></div>`;

function inicioC(produtos) {
  const por = (slug) => produtos.find((p) => p.slug === slug);
  const vt = (slug) => ` style="view-transition-name:p-${slug}"`;
  const semLazy = (h) => h.replace(' loading="lazy"', "");
  const painel = (slug, cor, frase, cta, fantasma = false) => {
    const p = por(slug); if (!p) return "";
    return `<article class="painel b-${cor}" data-painel>
    ${fantasma ? `<span class="fantasma" aria-hidden="true">${e(p.nome.split(" ")[0])}</span>` : ""}
    <div class="painel-in">
      <div class="bloco-txt"><p class="eyebrow">${e(p.cat)}</p><h2 data-palavras>${e(p.nome)}</h2><p>${frase}</p>
        <div class="acoes"><a class="btn cheio" href="/produtos/${e(p.slug)}/">${e(cta)}</a></div></div>
      <div class="painel-img" data-tilt><span class="halo" aria-hidden="true"></span>${foto(p.slug, p.nome, vt(p.slug))}</div>
    </div>
  </article>`;
  };
  const meio = (slug, cor, frase) => {
    const p = por(slug); if (!p) return "";
    return `<a class="meio b-${cor}" href="/produtos/${e(p.slug)}/" data-rev>
      <div class="bloco-txt"><h3>${e(p.nome)}</h3><p>${frase}</p></div>
      <div class="meio-img">${foto(p.slug, "", ` data-px="-0.04"${vt(p.slug)}`)}</div></a>`;
  };
  const fragr = [["amaciante-de-roupas", "Azul Intenso"], ["amaciante-carinho", "Carinho"], ["amaciante-tradicional", "Tradicional"], ["amaciante-encanto", "Encanto"]];
  const clientes = Math.floor(CIDADES.clientes / 100) * 100;
  return `<section class="capa-c" data-cena="capa"><div class="capa-pin">
  <div class="wrap capa-grade">
    <div class="capa-txt">
      <div class="chave" role="group" aria-label="Escolha o seu perfil"><button type="button" data-publico="casa" aria-pressed="true">Para sua casa</button><button type="button" data-publico="negocio" aria-pressed="false">Para o seu negócio</button></div>
      <h1><span data-so="casa" data-palavras>A casa bem cuidada tem uma marca.</span><span data-so="negocio" data-palavras hidden>Da nossa fábrica para a sua gôndola.</span></h1>
      <p class="lead"><span data-so="casa">Produtos de limpeza feitos em Minas para o dia a dia da sua família.</span><span data-so="negocio" hidden>Indústria mineira com fábrica, centro de distribuição e frota próprios. Desde 1988.</span></p>
      <div class="acoes" data-so="casa"><a class="btn cheio" href="/produtos/">Ver os produtos</a><a class="btn vazado" href="/onde-encontrar/">Onde encontrar</a></div>
      ${FILME ? `<a class="capa-filme" href="#filme"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Assistir ao filme</span></a>` : ""}
      <div class="acoes" data-so="negocio" hidden><a class="btn cheio" href="/contato/#comercial">Falar com o comercial</a><a class="btn vazado" href="/biblioteca-tecnica/">Documentos técnicos</a></div>
    </div>
  </div>
  <p class="capa-fim" aria-hidden="true">Desde 1988 na casa dos mineiros.</p>
  <div class="capa-palco">
    <span class="c-sol" aria-hidden="true"></span><span class="c-arco" aria-hidden="true"></span>
    <div class="trio-c">
      ${foto("limpa-aluminio", "Limpa Alumínio", ' class="g1"')}
      ${foto("lava-roupas-liquido", "Lava Roupas Líquido", ' class="g2"')}
      ${semLazy(foto("amaciante-de-roupas", "Amaciante de Roupas", ' class="g3" fetchpriority="high"'))}
      ${semLazy(foto("agua-sanitaria", "Água Sanitária", ' class="g4"'))}
      ${semLazy(foto("limpa-tudo", "Limpa Tudo", ' class="g5"'))}
    </div>
    <canvas class="espuma" aria-hidden="true"></canvas>
  </div>
</div></section>
${FILME
    ? `<section class="video-produto video-inst" id="filme"><div class="wrap"><h2>A DULAR por dentro, em um minuto.</h2><video controls playsinline preload="none"${existsSync("assets/video/institucional.jpg") ? ' poster="/assets/video/institucional.jpg"' : ""}><source src="/assets/video/institucional.mp4" type="video/mp4"></video></div></section>`
    : soPrevia(`<section class="video-produto video-inst" data-so-previa hidden><div class="wrap"><h2>A DULAR por dentro, em um minuto.</h2>${vaga("Filme institucional.", "Espaço reservado para o filme, logo abaixo da abertura. Ele entra depois das gravações de dezembro e só começa a carregar quando a pessoa aperta o play, para a página abrir rápido. Este bloco só aparece na prévia.")}</div></section>`)}
<section class="manifesto" id="manifesto" data-grupo="casa"><span class="sol-b" data-px="0.3" aria-hidden="true"></span><div class="wrap">
  <h2 data-scrub>Mais que limpeza. Produtos que levam conforto e bem-estar para dentro de casa.</h2>
</div></section>
<section class="cena-am" data-cena="amaciante" data-grupo="casa" data-ativo="0"><div class="am-pin">
  <div class="wrap am-topo"><h2>Amaciante DULAR em quatro fragrâncias.</h2>
    <ol class="am-nomes" aria-label="Fragrâncias">${fragr.map(([, nome], k) => `<li><button type="button" data-am="${k}"${k ? "" : ' class="on"'}>${nome}</button></li>`).join("")}</ol>
    <p class="am-nota">Com cápsulas de perfume, em embalagens de 2 e 5 litros.</p>
  </div>
  <div class="am-palco">
    <span class="am-fantasma" aria-hidden="true">${fragr[0][1]}</span>
    ${fragr.map(([slug, nome], k) => `<figure class="am-item${k ? "" : " ativo"}" style="--k:${k}" data-nome="${nome}">${foto(slug, "Amaciante " + nome, k ? "" : vt("amaciante-de-roupas"))}<figcaption><b>${nome}</b></figcaption></figure>`).join("")}
  </div>
  <div class="wrap am-base">
    <div class="am-pontos" aria-hidden="true"><i class="on"></i><i></i><i></i><i></i></div>
    <div class="acoes"><a class="btn cheio" href="/produtos/amaciante-de-roupas/">Ver as quatro fragrâncias</a></div>
    ${FOTOS["amaciante-concentrado"] ? "" : "<!-- O lançamento só aparece aqui quando a foto do Amaciante Concentrado chegar. -->"}${!FOTOS["amaciante-concentrado"] ? "" : `<a class="lancamento" href="/produtos/amaciante-concentrado/"><span class="selo">Lançamento</span><span><b>Amaciante Concentrado DULAR</b>Nas fragrâncias Sublime e Pétalas de Verão. 1 litro rende 4 litros.</span><span class="seta">Conhecer o lançamento</span></a>`}
  </div>
</div></section>
<section class="pilha" data-grupo="casa">
  ${painel("agua-sanitaria", "azul", "Limpeza e desinfecção para a casa inteira.", "Ver a Água Sanitária", true)}
  ${painel("limpa-tudo", "nevoa", "5 litros rendem até 400 litros de solução, na diluição indicada no rótulo.", "Ver o Limpa Tudo")}
  ${painel("lava-roupas-liquido", "amarelo", "Multiblue e Multigreen, em 3 e 5 litros.", "Ver o Lava Roupas Líquido")}
</section>
<section class="ambientes" id="limpeza-por-ambiente" data-grupo="casa" data-amb-ativo="cozinha"><div class="wrap">
  <div class="amb-topo"><h2 data-palavras>Cada canto da casa tem o seu produto.</h2></div>
  <div class="amb-grade">
    <div class="amb-lista" role="tablist" aria-label="Ambientes da casa">
      ${AMBIENTES.map((a, k) => `<button type="button" role="tab" id="amb-t-${a.id}" aria-controls="amb-p-${a.id}" aria-selected="${k === 0}" tabindex="${k ? -1 : 0}" data-amb="${a.id}">${e(a.nome)}</button>`).join("")}
    </div>
    <div class="amb-paineis">
      ${AMBIENTES.map((a, k) => `<div class="amb-painel" role="tabpanel" id="amb-p-${a.id}" aria-labelledby="amb-t-${a.id}"${k ? " hidden" : ""}>
        <p class="amb-frase">${e(a.frase)}</p>
        <div class="amb-prods">${a.itens.map(por).filter(Boolean).map((p) => `<a class="amb-prod" href="/produtos/${e(p.slug)}/">${foto(p.slug, "") || `<i aria-hidden="true">${e(p.nome[0])}</i>`}<span>${e(p.nome)}</span></a>`).join("")}</div>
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
<section class="forca" data-grupo="negocio"><div class="wrap">
  <div class="forca-txt"><h2 data-palavras>Uma indústria mineira que chega longe.</h2></div>
  <div class="forca-nums">
    <div><b data-conta="1988" data-cru>1988</b><span>Início da nossa história</span></div>
    <div><b data-conta="${clientes}" data-suf="+">${numero(clientes)}+</b><span>Clientes na carteira</span></div>
    <div><b data-conta="${CIDADES.cidades}">${numero(CIDADES.cidades)}</b><span>Cidades com clientes DULAR</span></div>
    <div><b data-conta="${CIDADES.estados}">${CIDADES.estados}</b><span>Estados</span></div>
  </div>
  <div class="mapa-caixa"><canvas class="mapa" data-mapa role="img" aria-label="Mapa de pontos com as principais cidades atendidas pela DULAR, concentradas em Minas Gerais"></canvas><p class="mapa-leg"><span><i></i>Fábrica, em Ribeirão das Neves</span><span><i class="p2"></i>Principais cidades atendidas</span></p></div>
  <div class="acoes"><a class="btn cheio" href="/onde-encontrar/">Tem DULAR na minha cidade?</a></div>
</div></section>
<section class="jornada" data-cena="jornada" data-grupo="negocio" id="do-tanque-a-gondola"><div class="j-pin">
  <div class="wrap j-topo"><h2>O caminho de cada produto, da fábrica até a sua casa.</h2></div>
  <div class="wrap j-via">
    <div class="j-linha" aria-hidden="true"><i class="j-fill"></i>${CAMINHAO}</div>
    <ol class="j-etapas">${JORNADA.map(([t, d], k) => `<li><span>0${k + 1}</span><h3>${t}</h3><p>${d}</p></li>`).join("")}</ol>
  </div>
</div></section>
<section class="b2b-c" data-grupo="negocio"><div class="wrap">
  <div class="cab" data-rev><div><h2>Leve a DULAR para a sua loja.</h2><p>Três passos para começar a comprar direto da indústria.</p></div><a class="btn cheio" href="/contato/#comercial">Falar com o comercial</a></div>
  <ol class="passos">
    <li data-rev><b>Conte sobre o seu negócio</b>Fale com o comercial e informe a sua cidade e o tipo de loja.</li>
    <li data-rev><b>Receba as condições</b>O comercial retorna com pedido mínimo, tabela e prazo de entrega da sua região.</li>
    <li data-rev><b>Faça o primeiro pedido</b>Um representante acompanha o pedido e as reposições seguintes.</li>
  </ol>
</div></section>
<section class="duvidas responde-c"><div class="wrap duvidas-grade">
  <div data-rev><p class="eyebrow verm">Dular Responde</p><h2>Dúvida na hora de usar? O rótulo responde.</h2><p>As perguntas mais comuns sobre mistura, diluição e armazenamento dos produtos.</p><a class="btn vazado" href="/dular-responde/">Ver todas as respostas</a></div>
  ${faq(RESPONDE.slice(0, 4))}
</div></section>
<section class="historia-b"><div class="wrap" data-rev>
  <img src="/assets/logo-branca.svg" alt="" width="220" height="128" loading="lazy" data-px="-0.1">
  <h2>Uma história mineira que começou em 1988.</h2>
  <p>A casinha vermelha com o sol nascendo lembra o motivo de tudo: cuidar bem do lar, todos os dias.</p>
  <a class="btn cheio" href="/nossa-historia/">Conhecer a nossa história</a>
</div></section>`;
}

const responde = () => `<section class="pg-topo"><div class="wrap">
  <p class="eyebrow verm">Dular Responde</p>
  <h1>Dúvidas sobre o uso dos produtos DULAR.</h1>
  <p class="lead">Respostas curtas sobre o uso seguro de cada produto, conferidas com os rótulos e as fichas de segurança.</p>
</div></section>
<section><div class="wrap duvidas-grade">
  <div><h2>Perguntas frequentes.</h2><p>Na dúvida, vale sempre o que está no rótulo do produto.</p><p>Não achou a sua pergunta? <a href="/contato/">Fale com o SAC</a>.</p></div>
  ${faq(RESPONDE)}
</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Cada produto tem a sua página.</h2>
  <p>Com indicações, modo de uso, cuidados e documentos.</p>
  <div class="acoes"><a class="btn azul" href="/produtos/">Ver os produtos</a><a class="btn linha-escura" href="/biblioteca-tecnica/">Biblioteca técnica</a></div>
</div></section>`;

// ---------- Onde encontrar: mapa do Brasil e busca por CEP ----------
const ondeEncontrar = () => `<section class="pg-topo"><div class="wrap">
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
  <div class="cab"><div><h2>Onde a DULAR chega.</h2><p>Minas Gerais concentra a maior parte dos clientes. A lista segue a ordem de presença.</p></div></div>
  <ul class="uf-lista">${CIDADES.uf.map((uf, k) => `<li${k ? "" : ' class="casa"'}><b>${uf}</b>${UF_NOME[uf] || uf}</li>`).join("")}</ul>
</div></section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Para lojas e distribuidores.</h2>
  <p>O comercial informa o pedido mínimo, a tabela e o prazo de entrega para a sua cidade.</p>
  <div class="acoes"><a class="btn azul" href="/contato/#comercial">Falar com o comercial</a><a class="btn linha-escura" href="/contato/">Contato e SAC</a></div>
</div></section>`;

// ---------- Produtos: seletor de linha e de produto, com a página completa logo abaixo ----------
const VARIANTES = JSON.parse(await readFile("data/variantes.json", "utf8"));
const DOCS = JSON.parse(await readFile("data/documentos.json", "utf8"));
const linhaDe = (p) => LINHAS.find((l) => l.nome === p.cat) || LINHAS[0];
const curto = (p) => p.emb.length ? p.emb.join(", ") : p.versoes.length ? `${p.versoes.length} versões` : "Consulte o comercial";
const img = (f, alt, extra = "") => FOTOS[f] ? `<img src="/assets/img/${f}.webp" alt="${e(alt)}" width="${FOTOS[f][0]}" height="${FOTOS[f][1]}" loading="lazy" decoding="async"${extra}>` : "";
const fotoDe = (p) => FOTOS[p.slug] ? p.slug : ((VARIANTES[p.slug] || [])[0] || {}).f || "";
const rotVar = (v) => [v.v, v.emb && v.emb.replace(/ /g, "\u00a0")].filter(Boolean).join(", ");
const peso = (kb) => kb >= 1024 ? (kb / 1024).toFixed(1).replace(".", ",") + " MB" : kb + " KB";
// Grafismos da marca: anéis do sol nascendo, bolhas e o divisor de linha com ponto do manual.
const ANEIS = `<span class="g-aneis" aria-hidden="true"><i></i><i></i><i></i></span>`;
const BOLHAS = `<span class="g-bolhas" aria-hidden="true"><i data-px="0.05"></i><i data-px="-0.08"></i><i data-px="0.11"></i><i data-px="-0.05"></i></span>`;
const DIVISOR = `<span class="divisor" aria-hidden="true"></span>`;
const TRES = `<span class="linhas tres" aria-hidden="true"><i></i><i></i><i></i></span>`;

function explorador(produtos, atual = null) {
  const linhas = LINHAS.map((l) => ({ ...l, itens: produtos.filter((p) => p.cat === l.nome) })).filter((l) => l.itens.length);
  const ativa = atual ? linhaDe(atual).id : linhas[0].id;
  const ambs = AMBIENTES.map((a) => ({ ...a, itens: a.itens.map((s) => produtos.find((p) => p.slug === s)).filter(Boolean) }));
  const pilula = (p, vt) => {
    const f = fotoDe(p), eh = atual && atual.slug === p.slug;
    return `<a class="exp-prod" href="/produtos/${e(p.slug)}/#explorador"${eh ? ' aria-current="page"' : ""}><span class="mini-f">${f ? img(f, "", vt && !eh ? ` style="view-transition-name:p-${p.slug}"` : "") : ""}</span><span class="tx"><b>${e(p.nome)}</b><small>${e(curto(p))}</small></span></a>`;
  };
  const item = (p, k, vt) => {
    const f = fotoDe(p);
    return `<a class="pr-item" href="/produtos/${e(p.slug)}/#explorador"><span class="pr-foto" data-px="${(k % 2 ? 0.04 : -0.04).toFixed(2)}">${f ? img(f, `${p.nome} DULAR`, vt ? ` style="view-transition-name:p-${p.slug}"` : "") : `<span class="sem">Foto em produção</span>`}</span><b>${e(p.nome)}</b><small>${e(curto(p))}</small></a>`;
  };
  const abas = `<div class="exp-linhas" data-grupo-modo="linha" role="group" aria-label="Linhas de produto">${linhas.map((l) => `<button type="button" class="exp-linha t-${l.cor}" data-linha="${l.id}" aria-pressed="${l.id === ativa}"><b>${e(l.nome)}</b><small>${l.itens.length} ${l.itens.length === 1 ? "produto" : "produtos"}</small></button>`).join("")}</div>
  <div class="exp-linhas exp-ambs" data-grupo-modo="amb" role="group" aria-label="Ambientes da casa" hidden>${ambs.map((a) => `<button type="button" class="exp-linha t-areia" data-linha="amb-${a.id}" aria-pressed="false"><b>${e(a.nome)}</b><small>${e(a.frase)}</small></button>`).join("")}</div>`;
  const cab = `<div class="exp-cab">
    <div class="exp-modo" role="group" aria-label="Como navegar pelo catálogo"><button type="button" data-modo="linha" aria-pressed="true">Por linha</button><button type="button" data-modo="amb" aria-pressed="false">Por ambiente</button></div>
    <button type="button" class="exp-busca" data-abrir-busca>${ICONE.lupa}<span>Buscar produto</span></button>
  </div>`;
  if (atual) return `<section class="exp compacto" id="explorador" data-exp data-inicial="${ativa}"><div class="wrap">
  <div class="exp-topo-c"><p class="exp-dica">Escolha a linha e o produto. A página completa abre logo abaixo.</p></div>
  ${cab}
  ${abas}
  <div class="exp-grupos">
    ${linhas.map((l) => `<div class="exp-produtos" data-de="${l.id}"${l.id === ativa ? "" : " hidden"}>${l.itens.map((p) => pilula(p, true)).join("")}</div>`).join("")}
    ${ambs.map((a) => `<div class="exp-produtos" data-de="amb-${a.id}" hidden>${a.itens.map((p) => pilula(p, false)).join("")}</div>`).join("")}
  </div>
</div></section>`;
  const palco = (id, cor, nome, frase, itens, vt) => `<div class="exp-palco t-${cor}" id="${id}" data-de="${id}"${id === ativa ? "" : " hidden"}>
    ${ANEIS}${BOLHAS}
    <div class="wrap">
      <div class="exp-palco-tx"><h2>${e(nome)}</h2><p>${e(frase)}</p>${DIVISOR}<p class="toque">Toque em um produto para abrir a página completa dele.</p></div>
      <div class="prateleira">${itens.map((p, k) => (id === ativa ? item(p, k, vt).replace(' loading="lazy"', "") : item(p, k, vt))).join("")}</div>
    </div>
  </div>`;
  return `<section class="exp grande" id="explorador" data-exp data-inicial="${ativa}"><div class="wrap">
  ${cab}
  ${abas}
</div>
<div class="exp-palcos">
  ${linhas.map((l) => palco(l.id, l.cor, l.nome, l.frase, l.itens, true)).join("")}
  ${ambs.map((a) => palco(`amb-${a.id}`, "areia", `Produtos para ${a.nome.toLowerCase()}`, a.frase, a.itens, false)).join("")}
</div></section>`;
}

function listaProdutos(produtos) {
  return `<section class="pg-topo exp-topo"><div class="wrap">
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
  <div class="cab"><div><h2>${grupos.length > 1 ? "Cada versão, em cada tamanho." : "Todos os tamanhos, lado a lado."}</h2></div></div>
  <div class="pp-grupos${grupos.length > 1 ? " varios" : ""}">${grupos.map((g) => `<div class="pp-grupo"${g.k ? ` role="group" aria-label="${e(g.k)}"` : ""}>${g.k ? `<h3>${e(g.k)}</h3>` : ""}<div class="pp-fila">${g.itens.map((v) => `<button type="button" class="pp-tam" data-var="${v.f}" data-sobe aria-label="Ver ${e(p.nome)} ${e(rotVar(v))} em destaque"><span class="im">${img(v.f, `${p.nome} DULAR ${rotVar(v)}`, ` style="--h:${FOTOS[v.f][1]}"`)}</span><b>${e(v.emb || v.v || "")}</b>${v.nota ? `<small>${e(v.nota)}</small>` : ""}</button>`).join("")}</div></div>`).join("")}</div>
  ${TRES}
</div></section>` : "";
  const grade = p.grade ? `<section class="pp-grade"><div class="wrap">
  <div class="cab"><div><h2>Capacidades e quantidades.</h2></div></div>
  <div class="tabela"><table><thead><tr><th scope="col">Capacidade</th><th scope="col">Linha</th><th scope="col">Quantidade por pacote</th></tr></thead><tbody>${p.grade.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
</div></section>` : "";
  const calc = p.dil ? `<div class="calc" data-calc data-ml="${p.dil.ml}" data-l="${p.dil.litros}" data-nome="${e(p.nome)}">
      <b>Calculadora de diluição</b>
      <p>Medida do rótulo para ${e(p.dil.uso)}: ${p.dil.ml} ml de produto para cada ${p.dil.litros} ${p.dil.litros === 1 ? "litro" : "litros"} de água.</p>
      <label>Quantos litros de água você vai usar? <input type="number" min="1" max="200" step="1" value="${p.dil.litros}" inputmode="numeric" data-calc-l></label>
      <output data-calc-r aria-live="polite">${p.dil.ml} ml de ${e(p.nome)}</output>
    </div>` : "";
  const uso = p.ind || p.uso ? `<section class="pp-uso"><div class="wrap pp-duas">
  ${p.ind ? `<div class="pp-bloco"><h2>Para que serve.</h2><p>${e(p.ind)}</p>${amb.length ? `<div class="notas">${amb.map((a) => `<span>${e(a.nome)}</span>`).join("")}</div>` : ""}</div>` : ""}
  ${p.uso ? `<div class="pp-bloco"><h2>Modo de uso.</h2><p>${e(p.uso)}</p>${calc}<p class="mini">Leia sempre as instruções do rótulo antes de usar.</p></div>` : ""}
</div></section>` : "";
  const cuidados = p.prec ? `<section class="pp-cuidados"><div class="wrap"><div class="pp-aviso"><h2>Use com segurança.</h2><p>${e(p.prec)}</p></div></div></section>` : "";
  const documentos = `<section class="pp-docs"><img class="marca-dagua" src="/assets/logo.svg" alt="" width="151" height="88" loading="lazy" aria-hidden="true"><div class="wrap">
  <div class="cab"><div><h2>Documentos para baixar.</h2><p>${docs.some((d) => d.tipo === "FDS") ? "A Ficha com Dados de Segurança (FDS) substituiu a antiga FISPQ. " : ""}${p.reg && p.anvisa ? `${e(p.reg)} na Anvisa: ${e(p.anvisa)}.` : ""}</p></div></div>
  ${soPrevia('<p class="nota" data-so-previa hidden style="margin-bottom:14px">Na prévia os PDFs não baixam. O download fica ativo no site publicado.</p>')}
  ${docs.length ? `<ul class="pp-lista-docs">${docs.map((d) => `<li class="doc"><span><b>${e(d.titulo)}</b><small>PDF, ${peso(d.kb)}</small></span><a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc>Baixar PDF<span class="so-leitor">: ${e(d.titulo)}, ${e(p.nome)}</span></a></li>`).join("")}</ul>` : `<p class="nota">Os documentos deste produto são enviados sob consulta. <a href="/contato/">Peça pelo formulário de contato</a>.</p>`}
</div></section>`;
  const video = existsSync(`assets/video/${p.slug}.mp4`)
    ? `<section class="video-produto"><div class="wrap"><h2>${e(p.nome)} em vídeo.</h2><video controls playsinline preload="metadata"${existsSync(`assets/video/${p.slug}.jpg`) ? ` poster="/assets/video/${p.slug}.jpg"` : ""}><source src="/assets/video/${p.slug}.mp4" type="video/mp4"></video></div></section>`
    : soPrevia(`<section class="video-produto" data-so-previa hidden><div class="wrap"><h2>${e(p.nome)} em vídeo.</h2><div class="video-vaga"><span>▶</span><p>Espaço reservado para o vídeo do produto. Este bloco só aparece na prévia e some do site enquanto não houver vídeo.</p></div></div></section>`);
  return `${explorador(produtos, p)}
<div class="sub-barra" data-sub><div class="wrap"><b>${e(p.nome)}</b><span>${e(p.cat)}</span><button type="button" class="btn vazado" data-ir="explorador">Trocar produto</button><a class="btn cheio" href="/contato/#comercial">Falar com o comercial</a></div></div>
<section class="pp-capa t-${l.cor}">
  <div class="pp-capa-grade">
    <div class="pp-cab"><p class="eyebrow">${e(p.cat)}</p><h1>${e(p.nome)}</h1></div>
    <div class="pp-palco" data-tilt>${ANEIS}${BOLHAS}<span class="pp-arco" aria-hidden="true"></span><div class="pp-foto" data-px="-0.04">${principal}</div><p class="pp-legenda" data-legenda>${vars[0] && rotVar(vars[0]) ? e(rotVar(vars[0])) : ""}</p>${minis}</div>
    <div class="pp-tx">
      ${p.desc ? `<p class="pp-lead">${e(p.desc)}</p>` : ""}
      ${p.selos ? `<ul class="pp-selos" aria-label="Destaques do rótulo">${p.selos.map((s) => `<li>${e(s)}</li>`).join("")}</ul>` : ""}
      ${p.rodape ? `<p class="pp-rodape">${e(p.rodape)}</p>` : ""}
      <div class="acoes"><a class="btn pp-b1" href="/onde-encontrar/">Onde encontrar</a><a class="btn pp-b2" href="/contato/#comercial">Falar com o comercial</a></div>
    </div>
  </div>
  <svg class="pp-onda" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46c180-34 380-44 600-22s420 54 620 40 160-30 220-40v56H0z"/></svg>
</section>
<section class="pp-fatos"><div class="wrap">
  <div class="cab"><div><h2>Ficha do produto.</h2></div></div>
  <dl class="pp-grade-fatos">${fatos.map(([a, b]) => `<div><dt>${e(a)}</dt><dd>${e(b)}</dd></div>`).join("")}</dl>
</div></section>
${familia}${grade}${uso}${cuidados}${documentos}${video}
<section class="pp-fim t-${l.cor}"><div class="wrap">
  <h2>Onde comprar ${e(p.nome)}.</h2>
  <div class="pp-fim-grade">
    <a class="pp-fim-cartao" href="/onde-encontrar/"><span class="eyebrow">Para a sua casa</span><b>Veja onde encontrar</b><small>Busque pelo seu CEP.</small></a>
    <a class="pp-fim-cartao" href="/contato/#comercial"><span class="eyebrow">Para o seu negócio</span><b>Peça uma cotação</b><small>Atendimento a lojas e distribuidores.</small></a>
  </div>
  <button type="button" class="btn pp-voltar" data-ir="explorador">Trocar produto</button>
</div></section>`;
}

function biblioteca(produtos) {
  const de = (p, tipo) => (DOCS[p.slug] || []).filter((d) => d.tipo === tipo);
  const linhas = produtos.filter((p) => p.fds || (DOCS[p.slug] || []).length).map((p) => {
    const fds = de(p, "FDS"), ft = de(p, "Ficha técnica");
    const versao = (d) => d.titulo.includes("(") ? d.titulo.slice(d.titulo.indexOf("(") + 1, -1) : "Ficha";
    return `<tr data-busca="${e((p.nome + " " + p.fds + " " + p.anvisa).toLowerCase())}">
    <th scope="row"><a href="/produtos/${e(p.slug)}/">${e(p.nome)}</a></th>
    <td>${fds.length ? fds.map((d) => `<a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc><span class="so-leitor">Baixar a </span>${e(p.fds)} (PDF)<span class="so-leitor"> de ${e(p.nome)}</span></a>`).join(" ") : e(p.fds || "Sob consulta")}</td>
    <td>${ft.length ? ft.map((d) => `<a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc><span class="so-leitor">Baixar a ficha técnica: </span>${e(versao(d))} (PDF)<span class="so-leitor"> de ${e(p.nome)}</span></a>`).join(" ") : "Sob consulta"}</td>
    <td>${e(p.reg && p.anvisa ? p.reg + " " + p.anvisa : p.reg || "Sob consulta")}</td></tr>`;
  });
  return `<section class="pg-topo"><div class="wrap">
  <h1>Fichas de segurança e fichas técnicas.</h1>
  <p class="lead">A Ficha com Dados de Segurança (FDS, antiga FISPQ), a ficha técnica e a situação na Anvisa de cada produto DULAR, em PDF, para compradores, fiscais e processos de licitação.</p>
</div></section>
<section><div class="wrap">
  <div class="cab"><div><p>Busque pelo nome do produto ou pelo código da FDS.</p></div>
  <input type="search" class="busca" id="busca-doc" placeholder="Buscar por produto ou código" aria-label="Buscar documento"></div>
  <div class="tabela"><table><thead><tr><th scope="col">Produto</th><th scope="col">FDS</th><th scope="col">Ficha técnica</th><th scope="col">Anvisa</th></tr></thead><tbody id="linhas-doc">${linhas.join("")}</tbody></table></div>
  <p class="nota" id="doc-vazio" role="status" style="margin-top:16px"></p>
  ${soPrevia('<p class="nota" data-so-previa hidden style="margin-top:16px">Na prévia os PDFs não baixam. O download fica ativo no site publicado.</p>')}
  <p class="nota" style="margin-top:16px">Precisa de outro documento? <a href="/contato/">Peça pelo formulário de contato</a> e informe o produto.</p>
</div></section>`;
}

const sobre = () => `<section class="pg-topo historia-topo"><span class="fantasma" data-px="0.2" aria-hidden="true">1988</span><div class="wrap">
  <h1>A história da DULAR começa em 1988.</h1>
  <p class="lead">A DULAR vem de uma indústria mineira que fabrica produtos de limpeza desde 1988. Em 2019 nasceu o Grupo LS, que une essa tradição à pesquisa de novos produtos.</p>
</div></section>
<section class="historia"><div class="wrap">
  <div class="marcos">
    <div data-rev><span>1988</span><h2 class="so-leitor">A trajetória da DULAR</h2><h3>O começo</h3><p>A Condisbrás, empresa mineira, começa a fabricar e vender produtos de limpeza. É dessa origem que vem a DULAR.</p></div>
    <div data-rev><span>2019</span><h3>Nasce o Grupo LS</h3><p>Uma fusão societária com a Condisbrás dá origem ao Grupo LS, que soma a tradição de três décadas ao investimento constante em pesquisa.</p></div>
    <div data-rev><span>Hoje</span><h3>Estrutura própria</h3><p>Produção, armazenagem e entrega ficam em Ribeirão das Neves, na Grande Belo Horizonte.</p></div>
    <div data-rev><span>MG e ES</span><h3>Onde estamos</h3><p>Produtos nas redes de supermercado, no atacado e no atacarejo de Minas Gerais e do Espírito Santo.</p></div>
  </div>
</div></section>
<section class="simbolo"><div class="wrap duas" style="align-items:center">
  <div class="simbolo-logo" data-rev><img src="/assets/logo.svg" alt="Logotipo da DULAR: a casinha vermelha com o sol nascendo" width="420" height="244" loading="lazy"></div>
  <div class="texto" data-rev>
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
  <div class="cab" style="margin-top:56px" data-rev><div><h2>Os valores que guiam a DULAR.</h2></div></div>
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
    <h2>Responsabilidade técnica em cada produto.</h2>
    <p>Todos os produtos têm Ficha com Dados de Segurança, e os saneantes são notificados ou registrados na Anvisa. A responsabilidade técnica é de químico registrado no CRQ-MG.</p>
    <p>Os documentos ficam abertos para consulta na <a href="/biblioteca-tecnica/">biblioteca técnica</a>.</p>
  </div>
  <div class="ficha" data-rev><h3>A empresa em resumo</h3>${dl([["Início da história", "1988, com a Condisbrás"], ["Grupo LS", "Criado em 2019"], ["Sede", "Ribeirão das Neves, MG"], ["Atendimento", "Minas Gerais e Espírito Santo"], ["Estrutura", "Fábrica, centro de distribuição e frota próprios"], ["Razão social", "LS Produtos de Limpeza Ltda"]])}</div>
</div></section>
${soPrevia(`<section class="video-produto" data-so-previa hidden><div class="wrap"><h2>Gente DULAR: quem faz a marca todos os dias.</h2>${vaga("Gente DULAR.", "Espaço reservado para os retratos e as histórias da equipe, que entram depois da gravação de 18/12. Este bloco só aparece na prévia.")}</div></section>`)}
<section class="chamada"><div class="wrap" data-rev>
  <h2>Faça parte dessa história.</h2>
  <p>Revenda os produtos DULAR ou venha trabalhar com a gente.</p>
  <div class="acoes"><a class="btn azul" href="/contato/#comercial">Falar com o comercial</a><a class="btn linha-escura" href="/trabalhe-conosco/">Trabalhe Conosco</a></div>
</div></section>`;

const trabalhe = () => `<section class="pg-topo"><div class="wrap">
  <p class="eyebrow verm">Trabalhe Conosco</p>
  <h1>Venha cuidar da casa de muita gente.</h1>
  <p class="lead">A DULAR fabrica produtos de limpeza em Ribeirão das Neves, na Grande Belo Horizonte. Se você quer crescer com a gente, envie o seu currículo.</p>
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
    campo("t-uf", "Estado", { nome: "uf", opcoes: UFS, auto: "address-level1" }),
    campo("t-area", "Área de interesse", { nome: "area", obrigatorio: true, opcoes: ["Produção", "Qualidade", "Logística e entrega", "Comercial", "Administrativo", "Outra"] }),
    `<fieldset class="campo inteiro curriculo"><legend>Currículo</legend>
      <div class="campo"><label for="t-arquivo">Arquivo em PDF, DOC ou DOCX, até 5 MB</label><input id="t-arquivo" name="arquivo" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></div>
      <div class="campo"><label for="t-link">Ou cole o link do currículo no Google Drive</label><input id="t-link" name="curriculo_link" type="url" inputmode="url" maxlength="300" placeholder="https://drive.google.com/..." autocomplete="off"></div>
      <p class="mini">Envie o arquivo ou o link. Um dos dois é obrigatório.</p>
    </fieldset>`,
    campo("t-msg", "Resumo da sua experiência", { nome: "mensagem", tipo: "area", inteiro: true, max: 3000 }),
  ], "Enviar cadastro", " data-curriculo")}
</div></section>`;

const contato = (produtos) => `<section class="pg-topo"><div class="wrap">
  <h1>Contato e SAC da DULAR.</h1>
  <p class="lead">Escolha o motivo do contato e preencha o formulário. A mensagem chega direto à equipe responsável.</p>
</div></section>
<section><div class="wrap"><div class="duas">
  <div style="display:flex;flex-direction:column;gap:16px">
    <p>Para dúvida ou reclamação sobre um produto, tenha a embalagem em mãos: o lote e a validade ficam impressos nela e ajudam a equipe a responder mais rápido.</p>
    <p class="mini">Em caso de ingestão ou contato do produto com os olhos, siga as orientações do rótulo e procure atendimento médico levando a embalagem.</p>
    <div class="ficha"><dl><dt>SAC</dt><dd>${FONES.map(([n, t]) => `<a href="tel:${t}">${n}</a>`).join(" e ")}</dd>${WHATS ? `<dt>WhatsApp</dt><dd><a href="https://wa.me/${WHATS}" rel="noopener">${WHATS_FMT}</a></dd>` : ""}<dt>E-mail</dt><dd><a href="mailto:sac@dularlimpeza.com.br">sac@dularlimpeza.com.br</a></dd><dt>Instagram</dt><dd><a href="https://www.instagram.com/dularlimpeza/" rel="noopener">@dularlimpeza</a></dd></dl></div>
  </div>
  <div id="comercial">${formulario("contatos", [
    campo("c-motivo", "Motivo do contato", { nome: "motivo", obrigatorio: true, opcoes: ["Comprar para minha casa", "Mercado ou varejo", "Distribuidor ou licitação", "SAC", "Trabalhe conosco", "Outro"] }),
    campo("c-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
    campo("c-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
    campo("c-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
    campo("c-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
    campo("c-uf", "Estado", { nome: "uf", opcoes: UFS, auto: "address-level1" }),
    `<div class="campos campo inteiro" id="campos-sac" hidden>${campo("c-produto", "Produto", { nome: "produto", opcoes: produtos.map((p) => p.nome) })}${campo("c-lote", "Número do lote", { nome: "lote", max: 60 })}${campo("c-validade", "Data de validade", { nome: "validade", max: 20 })}</div>`,
    campo("c-msg", "Mensagem", { nome: "mensagem", tipo: "area", inteiro: true, max: 3000 }),
  ], "Enviar mensagem")}</div>
</div></div></section>`;

// ---------- Seja distribuidor: página de captação de leads B2B ----------
// É uma página à parte: tem barra e rodapé próprios e o site só chega nela pelo rodapé.
const FAQ_B2B = [
 [
  "Qual é o pedido mínimo?",
  "Depende da região e do perfil do negócio. O comercial informa o valor ao responder o seu cadastro."
 ],
 [
  "Como recebo a tabela de preços?",
  "A tabela é enviada pelo comercial depois do cadastro, de acordo com a sua região e o seu volume."
 ],
 [
  "Qual é o prazo de entrega?",
  "O prazo varia conforme a rota. A DULAR entrega com frota própria em Minas Gerais e no Espírito Santo."
 ],
 [
  "Quais produtos posso revender?",
  "A linha completa: água sanitária, cloro, desinfetantes, lava roupas, amaciantes, detergente, limpa alumínio, limpadores e sacos de lixo."
 ],
 [
  "Vocês fornecem documentos para licitação?",
  "Sim. As fichas de segurança e a situação na Anvisa estão na biblioteca técnica, e os demais documentos podem ser pedidos ao comercial."
 ]
];
const LP_MIX = ["agua-sanitaria-5l", "amaciante-carinho-5l", "detergente-lava-loucas-neutro-5l", "desinfetante-lavanda-5l", "super-cloro-5l", "sabonete-liquido-erva-doce-5l", "limpa-tudo", "amaciante-azul-intenso-5l"];
const lpTopo = () => `<header class="lp-barra"><div class="wrap">
  <a class="marca" href="/" aria-label="DULAR, conhecer o site"><img src="/assets/logo.svg" alt="DULAR Produtos de Limpeza" width="151" height="88"></a>
  <div class="lp-barra-acoes"><a class="lp-fone" href="tel:${FONES[0][1]}"><span>Comercial</span> ${FONES[0][0]}</a><a class="btn azul" href="#cadastro">Pedir a tabela</a></div>
</div></header>`;
const lpRodape = () => `<footer class="lp-rodape"><div class="wrap">
  <img src="/assets/logo-branca.svg" alt="DULAR Produtos de Limpeza" width="151" height="88" loading="lazy">
  <p>LS Produtos de Limpeza Ltda, CNPJ 34.807.607/0001-08. Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG, CEP 33.830-123.</p>
  <p class="lp-rodape-links"><a href="/">Conhecer o site da DULAR</a> <a href="/privacidade/">Privacidade e cookies</a> <a href="/termos/">Termos de uso</a> ${FONES.map(([n, t]) => `<a href="tel:${t}">${n}</a>`).join(" ")}</p>
</div><div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div></footer>
<a class="lp-fixo btn azul" href="#cadastro" data-lp-fixo>Pedir a tabela</a>`;
const parceiro = (produtos) => {
  const linhas = LINHAS.map((l) => ({ ...l, itens: produtos.filter((p) => p.cat === l.nome) })).filter((l) => l.itens.length);
  return `<section class="lp-capa"><div class="wrap lp-capa-grade">
  <div class="lp-capa-tx">
    <h1>Revenda DULAR na sua região.</h1>
    <p class="lp-lead">Distribuidores, atacados, atacarejos e lojas: envie o cadastro e o comercial da DULAR retorna com a tabela, o pedido mínimo e o prazo de entrega para a sua cidade.</p>
  </div>
  <div class="lp-form" id="cadastro">
    <h2>Cadastro comercial</h2>
    <p>Leva um minuto. O retorno vem pelo telefone ou e-mail informado.</p>
    ${formulario("parceiros_leads", [
      campo("d-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
      campo("d-empresa", "Empresa", { nome: "empresa", obrigatorio: true, auto: "organization" }),
      campo("d-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
      campo("d-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
      campo("d-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
      campo("d-uf", "Estado", { nome: "uf", obrigatorio: true, opcoes: UFS, auto: "address-level1" }),
      campo("d-perfil", "Perfil do negócio", { nome: "perfil", obrigatorio: true, inteiro: true, opcoes: ["Distribuidor", "Atacadista", "Atacarejo", "Rede de supermercados", "Mercado ou loja", "Representante comercial"] }),
      campo("d-cnpj", "CNPJ", { nome: "cnpj", max: 20 }),
      campo("d-msg", "Volume mensal estimado", { nome: "mensagem", max: 300 }),
    ], "Pedir a tabela", " data-origem")}
  </div>
  <ul class="lp-fatos">
    <li>${produtos.length} produtos em ${linhas.length} linhas, de 500 ml a 5 litros</li>
    <li>Fábrica, centro de distribuição e frota próprios, na Grande Belo Horizonte</li>
    <li>Fichas de segurança (FDS) e fichas técnicas para compras e licitações</li>
  </ul>
</div>
<div class="lp-prateleira" aria-hidden="true">${LP_MIX.filter((f) => FOTOS[f]).map((f) => img(f, "")).join("")}</div>
</section>
<section class="lp-prova"><div class="wrap">
  <p class="lp-frase">Mais de ${numero(CIDADES.clientes)} clientes em ${numero(CIDADES.cidades)} cidades de ${CIDADES.estados} estados já compram DULAR.</p>
  <p>Minas Gerais concentra a maior parte deles.</p>
</div></section>
<section class="lp-mix"><div class="wrap">
  <h2>O mix que vai para a sua prateleira.</h2>
  <div class="lp-linhas">${linhas.map((l) => `<div><h3>${e(l.nome)}</h3><ul>${l.itens.map((p) => `<li><a href="/produtos/${e(p.slug)}/">${e(p.nome)}</a><span>${(p.emb || []).map(e).join(", ")}</span></li>`).join("")}</ul></div>`).join("")}</div>
  <p class="lp-nota">Cada produto tem página própria, com fotos das embalagens, modo de uso e documentos. <a href="/produtos/">Abrir o catálogo completo</a></p>
</div></section>
<section class="lp-motivos"><div class="wrap lp-duas">
  <h2>Por que trabalhar com a DULAR.</h2>
  <dl class="lp-ficha">
    <div><dt>Seis linhas em um fornecedor só</dt><dd>Da água sanitária ao saco de lixo, passando por roupas, cozinha, limpeza pesada e cuidado pessoal.</dd></div>
    <div><dt>Documentação em dia</dt><dd>As Fichas com Dados de Segurança, as fichas técnicas e a situação de cada produto na Anvisa ficam reunidas na <a href="/biblioteca-tecnica/">biblioteca técnica</a>, à mão para compradores, fiscais e licitações.</dd></div>
    <div><dt>Marca que o cliente já conhece</dt><dd>A DULAR está nas casas e no comércio mineiro desde 1988.</dd></div>
    <div><dt>Um representante por perto</dt><dd>Ele acompanha o primeiro pedido e as reposições, com os materiais de cada campanha.</dd></div>
  </dl>
</div></section>
<section class="lp-como"><div class="wrap">
  <h2>Como funciona.</h2>
  <ol class="passos">
    <li><b>Você envia o cadastro</b>Cidade, perfil do negócio e volume estimado bastam para começar.</li>
    <li><b>O comercial retorna</b>Com o pedido mínimo, a tabela de preços e o prazo de entrega da sua região.</li>
    <li><b>O representante acompanha</b>Do primeiro pedido às reposições.</li>
  </ol>
  <p class="lp-perfis">Atendemos distribuidores, atacadistas, atacarejos, redes de supermercados, mercados, lojas e representantes comerciais.</p>
</div></section>
<section class="lp-faq"><div class="wrap lp-duas">
  <h2>Dúvidas de quem revende.</h2>
  <div class="faq">${FAQ_B2B.map(([q, a]) => `<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join("")}</div>
</div></section>
<section class="lp-fim"><div class="wrap">
  <h2>Peça a tabela da sua região.</h2>
  <div class="acoes"><a class="btn sol" href="#cadastro">Pedir a tabela</a>${WHATS ? `<a class="btn claro" href="https://wa.me/${WHATS}?text=${encodeURIComponent("Olá! Quero revender DULAR na minha região.")}" rel="noopener">Falar pelo WhatsApp</a>` : ""}</div>
</div></section>`;
};

const documento = (titulo, html) => `<section><div class="wrap"><div class="texto"><h1>${e(titulo)}</h1>${html}</div></div></section>`;

const privacidade = () => documento("Privacidade e cookies", `
<p>Esta política explica como a DULAR trata os dados pessoais de quem usa este site, de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
<h2>1. Quem é o controlador</h2>
<p>LS Produtos de Limpeza Ltda (DULAR Produtos de Limpeza), CNPJ 34.807.607/0001-08, com sede na Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG. Contato do encarregado pelo tratamento de dados: dpo@dular.com.br.</p>
<h2>2. Dados que coletamos e por quê</h2>
<ul>
<li><b style="font-weight:500">Contato e SAC:</b> nome, telefone, e-mail, cidade, estado e mensagem, para responder à sua solicitação. Em atendimentos sobre produto, também o produto, o lote e a validade informados.</li>
<li><b style="font-weight:500">Seja distribuidor:</b> nome, empresa, CNPJ, cidade, estado, perfil do negócio, telefone e e-mail, para o contato comercial que você pediu. Se você chegou por um anúncio ou link de campanha, guardamos também o nome da campanha que aparece no endereço da página.</li>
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
<p>Na busca por CEP, o número digitado é consultado na AwesomeAPI e, se ela não responder, no ViaCEP.${FRAUNCES ? "" : " Para exibir a fonte dos títulos, o navegador baixa o arquivo do Google Fonts, que recebe o endereço IP do visitante."}${GEO.local ? "" : " O contorno do mapa do Brasil é carregado do cdnjs, da Cloudflare."}</p>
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

// Portal do representante: a página entrega só a moldura. As telas são montadas por assets/portal*.js depois do login.
const representante = () => `<div id="portal" class="pt">
  <noscript><div class="wrap texto"><h1>Portal do representante</h1><p>O portal precisa de JavaScript para funcionar. Ative o JavaScript no navegador e recarregue a página.</p><p><a href="/">Voltar ao site da DULAR</a></p></div></noscript>
</div>`;

const simples = (titulo, paragrafos) => `<section><div class="wrap"><div style="max-width:70ch;display:flex;flex-direction:column;gap:16px"><h1>${e(titulo)}</h1>${paragrafos.map((p) => `<p>${p}</p>`).join("")}</div></div></section>`;

async function escrever(caminho, html) {
  const arq = path.join(OUT, caminho, caminho.endsWith("/") ? "index.html" : "");
  await mkdir(path.dirname(arq), { recursive: true });
  await writeFile(arq, html);
}


// ---------- Terceiros: com rede, a geração traz o contorno do mapa e a fonte dos títulos para dentro do site ----------
// Assim o visitante não baixa nada de cdnjs nem do Google Fonts. Sem rede, o site continua usando os dois endereços.
async function baixar(url, opcoes = {}) {
  if (process.env.SEM_REDE === "1") throw new Error("SEM_REDE=1");
  const r = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function trazerGeo() {
  if (existsSync("assets/brasil.json")) return;
  try {
    const arq = await baixar(GEO_URL);
    if (!arq.includes("braTopo")) throw new Error("arquivo sem o contorno do Brasil");
    await mkdir(path.join(OUT, "assets", "geo"), { recursive: true });
    await writeFile(path.join(OUT, "assets", "geo", "datamaps.bra.min.js"), arq);
    GEO = { local: true, sri: "" };
    console.log(`Mapa: contorno do Brasil servido pelo próprio site (sha384-${createHash("sha384").update(arq).digest("base64")}).`);
  } catch (err) {
    console.log(`Mapa: contorno do Brasil segue no cdnjs (${err.message}).`);
  }
}
async function trazerFontes() {
  try {
    const css = (await baixar(FONTES_URL, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36" } })).toString("utf8");
    const urls = [...new Set([...css.matchAll(/url\((https?:\/\/[^)\s]+\.woff2)\)/g)].map((m) => m[1]))];
    if (!css.includes("@font-face") || !urls.length) throw new Error("resposta sem arquivos woff2");
    let local = css;
    const nomes = {};
    for (const [k, u] of urls.entries()) {
      const nome = `fraunces-${k + 1}.woff2`;
      await writeFile(path.join(OUT, "assets", "fontes", nome), await baixar(u));
      local = local.split(u).join(`fontes/${nome}`);
      nomes[u] = nome;
    }
    const blocos = css.split("@font-face");
    const bloco = blocos.find((b) => /font-weight:\s*300/.test(b) && /U\+0000-00FF/i.test(b)) || blocos[1] || "";
    const principal = nomes[(bloco.match(/url\(([^)\s]+)\)/) || [])[1]] || "fraunces-1.woff2";
    const arqCss = path.join(OUT, "assets", "site.css");
    await writeFile(arqCss, local.replace(/\/\*[^*]*\*\/\s*/g, "") + "\n" + (await readFile(arqCss, "utf8")));
    FRAUNCES = { principal };
    console.log(`Fontes: Fraunces servida pelo próprio site (${urls.length} arquivo(s)).`);
  } catch (err) {
    console.log(`Fontes: Fraunces segue no Google Fonts (${err.message}).`);
  }
}
// Cabeçalhos de segurança e cache (Cloudflare Pages e Netlify leem o arquivo _headers na raiz do site).
async function cabecalhos() {
  const hashes = new Set();
  const varrer = async (dir) => {
    for (const d of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (d.name !== "assets") await varrer(p); continue; }
      if (!d.name.endsWith(".html")) continue;
      for (const m of (await readFile(p, "utf8")).matchAll(/<script>([\s\S]*?)<\/script>/g)) hashes.add(`'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
    }
  };
  await varrer(OUT);
  const geoFora = !GEO.local && !existsSync("assets/brasil.json");
  const fontesFora = !FRAUNCES;
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(" ")}${geoFora ? ` ${GEO_URL}` : ""}`,
    `style-src 'self'${fontesFora ? " https://fonts.googleapis.com" : ""} 'unsafe-inline'`,
    `style-src-elem 'self'${fontesFora ? " https://fonts.googleapis.com" : ""}`,
    "style-src-attr 'unsafe-inline'",
    `font-src 'self'${fontesFora ? " https://fonts.gstatic.com" : ""}`,
    "img-src 'self' data:",
    "media-src 'self'",
    `connect-src 'self' ${new URL(SUPABASE_URL).origin} https://cep.awesomeapi.com.br https://viacep.com.br https://api.pwnedpasswords.com`,
    "form-action 'self'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'", "manifest-src 'self'", "upgrade-insecure-requests",
  ].join("; ");
  const cspPortal = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
    `connect-src ${new URL(SUPABASE_URL).origin} https://api.pwnedpasswords.com`, "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'", "manifest-src 'self'"].join("; ");
  const cache = (caminho, valor) => `${caminho}\n  Cache-Control: ${valor}\n`;
  return `# Gerado pelo build.mjs. Formato Cloudflare Pages e Netlify.
# style-src-attr 'unsafe-inline' cobre os atributos style="" da marcação; não há <style> nem script inline além do registrado no hash.
# HSTS sem includeSubDomains de propósito: acrescente só depois de confirmar que todos os subdomínios respondem em HTTPS.
/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), bluetooth=(), browsing-topics=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=(), xr-spatial-tracking=()
  Cross-Origin-Opener-Policy: same-origin

# Portal do representante: nunca fica em cache, não é indexado e não envia o endereço de origem a outros sites.
# A segunda política vale junto com a geral (o navegador aplica as duas): no portal só rodam scripts do próprio site,
# não existe estilo embutido e as únicas conexões são com o Supabase e com a conferência de senhas vazadas.
${["/representante", "/representante/*"].map((c) => `${c}\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: ${cspPortal}\n`).join("")}
${cache("/assets/fontes/*", "public, max-age=31536000, immutable")}${["/assets/img/*", "/assets/redes/*", "/assets/geo/*", "/assets/video/*", "/assets/logo.svg", "/assets/logo-branca.svg", "/assets/og.jpg", "/assets/brasil.json"].map((c) => cache(c, "public, max-age=604800, stale-while-revalidate=86400")).join("")}${cache("/assets/docs/*", "public, max-age=86400")}${["/assets/site.css", "/assets/site.js", "/assets/imersao.js", "/assets/produtos.js", "/assets/mapa.js", "/assets/cidades.json", "/assets/portal.css", "/assets/portal.js", "/assets/portal-telas.js", "/assets/portal-gestao.js"].map((c) => cache(c, "public, max-age=600, stale-while-revalidate=86400")).join("")}`;
}

const produtos = await carregarProdutos();
BUSCA = produtos.map((p) => [p.slug, p.nome, p.cat, FOTOS[p.slug] ? 1 : 0]);
CATALOGO = produtos.map((p) => ({ slug: p.slug, nome: p.nome, embalagens: p.emb || [] }));
const semRede = REDES.filter((r) => !r.url).map((r) => r.nome);
if (semRede.length) console.log(`Redes sem endereço confirmado (ícone sem link): ${semRede.join(", ")}`);
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("assets", path.join(OUT, "assets"), { recursive: true });
if (!PREVIA) await rm(path.join(OUT, "assets", "portal-demo.js"), { force: true });
await trazerGeo();
await trazerFontes();

const organizacao = {
  "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organizacao`, name: "DULAR Produtos de Limpeza", legalName: "LS Produtos de Limpeza Ltda",
  url: `${SITE_URL}/`, logo: `${SITE_URL}/assets/logo.svg`, email: "sac@dularlimpeza.com.br", telephone: "+55-31-3627-8199", taxID: "34.807.607/0001-08",
  contactPoint: [{ "@type": "ContactPoint", contactType: "customer service", telephone: "+55-31-3627-8199", email: "sac@dularlimpeza.com.br", areaServed: "BR", availableLanguage: "pt-BR" }],
  ...(REDES.some((r) => r.url) ? { sameAs: REDES.filter((r) => r.url).map((r) => r.url) } : {}),
  address: { "@type": "PostalAddress", streetAddress: "Rodovia BR-040, km 505 ao 509, Vale das Acácias", postalCode: "33830-123", addressLocality: "Ribeirão das Neves", addressRegion: "MG", addressCountry: "BR" },
};
const siteWeb = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: "DULAR Produtos de Limpeza", url: `${SITE_URL}/`, inLanguage: "pt-BR", publisher: { "@id": `${SITE_URL}/#organizacao` } };
const paginas = [
  ["/", { titulo: "Produtos de Limpeza DULAR | Fábrica em Minas desde 1988", descricao: "Água sanitária, desinfetante, amaciante, lava roupas e mais: produtos de limpeza DULAR, fabricados em Ribeirão das Neves (MG) desde 1988.", corpo: inicioC(produtos), nav: "inicio", schema: [organizacao, siteWeb] }],
  ["/produtos/", { titulo: "Produtos de Limpeza DULAR | Catálogo por linha e ambiente", descricao: "Catálogo DULAR: água sanitária, desinfetante, amaciante, lava roupas, detergente, limpa alumínio e mais, com embalagens e documentos técnicos.", corpo: listaProdutos(produtos), nav: "produtos", scripts: ["produtos"], trilha: [["Produtos", "/produtos/"]] }],
  ["/biblioteca-tecnica/", { titulo: "FDS (antiga FISPQ) e Fichas Técnicas em PDF | DULAR", descricao: "Baixe a Ficha com Dados de Segurança (FDS, antiga FISPQ) e a ficha técnica dos produtos de limpeza DULAR, com o registro ou a notificação na Anvisa.", corpo: biblioteca(produtos), nav: "biblioteca", trilha: [["Biblioteca técnica", "/biblioteca-tecnica/"]] }],
  ["/nossa-historia/", { titulo: "Nossa História | DULAR, indústria mineira desde 1988", descricao: "Desde 1988 a DULAR fabrica produtos de limpeza em Ribeirão das Neves, na Grande Belo Horizonte. Conheça a história, o símbolo e os valores da marca.", corpo: sobre(), nav: "sobre", trilha: [["Nossa História", "/nossa-historia/"]] }],
  ["/trabalhe-conosco/", { titulo: "Trabalhe na DULAR | Vagas em Ribeirão das Neves (MG)", descricao: "Envie o seu currículo para as vagas da DULAR em Ribeirão das Neves (MG): produção, qualidade, logística, comercial e administrativo.", corpo: trabalhe(), nav: "trabalhe", trilha: [["Trabalhe Conosco", "/trabalhe-conosco/"]] }],
  ["/onde-encontrar/", { titulo: "Onde Comprar Produtos DULAR | Busca por CEP e cidade", descricao: `Digite o CEP ou o nome da cidade e veja onde tem DULAR. Clientes em ${numero(CIDADES.cidades)} cidades de ${CIDADES.estados} estados.`, corpo: ondeEncontrar(), nav: "onde", scripts: ["mapa"], trilha: [["Onde encontrar", "/onde-encontrar/"]] }],
  ["/dular-responde/", { titulo: "Dúvidas sobre Produtos de Limpeza | Dular Responde", descricao: "Pode misturar água sanitária com outro produto? Como diluir? Respostas sobre o uso seguro dos produtos DULAR, conferidas com os rótulos.", corpo: responde(), trilha: [["Dular Responde", "/dular-responde/"]], schema: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: RESPONDE.map(([q, r]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: r } })) } }],
  ["/contato/", { titulo: "Contato e SAC | DULAR Produtos de Limpeza", descricao: "Fale com a DULAR: SAC, comercial, varejo e distribuidores. Telefones (31) 3627-8199 e 3627-7958.", corpo: contato(produtos), nav: "contato", trilha: [["Contato e SAC", "/contato/"]] }],
  ["/seja-distribuidor/", { titulo: "Seja Distribuidor DULAR | Produtos de limpeza para revenda", descricao: "Revenda produtos de limpeza DULAR, fabricados em Ribeirão das Neves (MG) desde 1988. Peça a tabela, o pedido mínimo e o prazo de entrega para a sua cidade.", corpo: parceiro(produtos), lp: { antes: lpTopo(), depois: lpRodape() }, nav: "parceiro", trilha: [["Seja distribuidor", "/seja-distribuidor/"]] }],
  ["/representante/", { titulo: "Portal do Representante | DULAR", descricao: "Acesso individual dos representantes comerciais da DULAR a tabelas de preço, pedidos, materiais de venda e documentos de licitação.", corpo: representante(), nav: "representante", robots: "noindex,follow", portal: true, scripts: ["portal", "portal-telas"] }],
  ["/privacidade/", { titulo: "Privacidade e cookies | DULAR", descricao: "Como a DULAR trata os dados enviados pelo site e como o site usa cookies, de acordo com a LGPD.", corpo: privacidade(), trilha: [["Privacidade e cookies", "/privacidade/"]] }],
  ["/termos/", { titulo: "Termos de uso | DULAR", descricao: "Termos de uso do site da DULAR Produtos de Limpeza.", corpo: termos(), trilha: [["Termos de uso", "/termos/"]] }],
];
// Descrição da página de produto: frase completa, sem cortar no meio (até 158 caracteres).
const descricaoProduto = (p) => {
  const docs = (DOCS[p.slug] || []).length;
  const base = `${p.nome} DULAR${p.emb.length ? ` em ${lista(p.emb)}` : ""}.`;
  const frase = ((p.ind || p.desc || "").match(/^[^.]*\./) || [""])[0];
  const veja = [p.uso ? "modo de uso" : "", p.prec ? "cuidados" : "", docs ? "FDS em PDF" : ""].filter(Boolean);
  const fim = veja.length ? ` Veja ${lista(veja)}.` : "";
  return [`${base} ${frase}${fim}`, `${base} ${frase}`, `${base}${fim}`, base].map((x) => x.replace(/\s+/g, " ").trim()).find((x) => x.length <= 158) || base;
};
for (const p of produtos) {
  paginas.push([`/produtos/${p.slug}/`, {
    titulo: `${p.nome} DULAR${p.emb.length ? ` ${lista(p.emb)}` : ""} | ${(DOCS[p.slug] || []).length ? "Modo de uso e FDS" : "Produtos de Limpeza"}`,
    descricao: descricaoProduto(p),
    corpo: produto(p, produtos), nav: "produtos", scripts: ["produtos"], trilha: [["Produtos", "/produtos/"], [p.nome, `/produtos/${p.slug}/`]],
    schema: { "@context": "https://schema.org", "@type": "Product", name: `${p.nome} DULAR`, category: p.tipo, brand: { "@type": "Brand", name: "DULAR" }, manufacturer: { "@type": "Organization", name: "DULAR Produtos de Limpeza", url: `${SITE_URL}/` }, ...(p.desc || p.ind ? { description: p.desc || p.ind } : {}), url: `${SITE_URL}/produtos/${p.slug}/`, ...(fotoDe(p) ? { image: `${SITE_URL}/assets/img/${fotoDe(p)}.webp` } : {}), ...(p.anvisa && p.reg ? { additionalProperty: [{ "@type": "PropertyValue", name: `${p.reg} na Anvisa`, value: p.anvisa }] } : {}) },
  }]);
}
// Data da última mudança de conteúdo de cada página: muda só quando o texto principal muda (data/lastmod.json).
const ARQ_DATAS = "data/lastmod.json";
const datas = existsSync(ARQ_DATAS) ? JSON.parse(await readFile(ARQ_DATAS, "utf8")) : {};
const hoje = new Date().toISOString().slice(0, 10);
let datasMudaram = false;
for (const [caminho, dados] of paginas) {
  const html = pagina({ caminho, ...dados });
  const miolo = (html.match(/<title>[\s\S]*?<\/title>|<meta name="description"[^>]*>|<main id="conteudo">[\s\S]*<\/main>/g) || []).join("");
  const marca = createHash("sha1").update(miolo).digest("hex").slice(0, 16);
  if (!datas[caminho] || datas[caminho][0] !== marca) { datas[caminho] = [marca, hoje]; datasMudaram = true; }
  await escrever(caminho, html);
}
if (datasMudaram && !PREVIA) await writeFile(ARQ_DATAS, JSON.stringify(Object.fromEntries(Object.entries(datas).sort()), null, 1) + "\n");
await escrever("404.html", pagina({ caminho: "/404.html", robots: "noindex", titulo: "Página não encontrada | DULAR", descricao: "Página não encontrada.", corpo: simples("Não encontramos esta página", ["O endereço pode ter mudado ou sido digitado de outro jeito.", 'Volte ao <a href="/">início</a>, veja os <a href="/produtos/">produtos</a> ou <a href="/contato/">fale com a DULAR</a>.']) }));
await escrever("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paginas.filter(([, d]) => !(d.robots || "").includes("noindex")).map(([c]) => `  <url><loc>${e(SITE_URL + c)}</loc><lastmod>${datas[c][1]}</lastmod></url>`).join("\n")}\n</urlset>\n`);
await escrever("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
if (!PREVIA) await escrever("_headers", await cabecalhos());
console.log(`Site gerado em ${OUT}/ com ${paginas.length + 1} páginas.`);
