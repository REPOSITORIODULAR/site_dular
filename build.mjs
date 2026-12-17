// Gerador do site DULAR. Sem dependências: `node build.mjs` cria a pasta dist/.
// Os produtos vêm do Supabase (só os publicados); se a rede falhar, usa data/produtos.json.
import { mkdir, writeFile, readFile, cp, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const SITE_URL = (process.env.SITE_URL || "https://www.dularlimpeza.com.br").replace(/\/$/, "");
const SUPABASE_URL = process.env.SUPABASE_URL || "https://iamtbvyerhnkvgitqwqh.supabase.co";
// Chave publicável: feita para ficar no navegador. O acesso é limitado pelas regras do banco.
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_0pXl9dWwJWsyRvvqQa1mIQ_DzBRpwnz";
const OUT = process.env.OUT || "dist";
// PREVIA=1 gera a versão de aprovação: só ela leva os espaços reservados (vídeos, Gente DULAR) e todos os scripts em todas as telas.
const PREVIA = process.env.PREVIA === "1";
// Códigos de verificação dos buscadores (opcionais): entram só na página inicial. O Search Console também aceita a verificação por DNS.
const soCodigo = (v) => (/^[A-Za-z0-9_-]{8,120}$/.test(v || "") ? v : "");
const VERIFICACOES = [["google-site-verification", soCodigo(process.env.GOOGLE_SITE_VERIFICATION)], ["msvalidate.01", soCodigo(process.env.BING_SITE_VERIFICATION)],
  ["facebook-domain-verification", soCodigo(process.env.META_DOMAIN_VERIFICATION)]]
  .filter(([, v]) => v).map(([n, v]) => `\n<meta name="${n}" content="${v}">`).join("");
const soPrevia = (html) => (PREVIA ? html : "");
// Medição de visitas e conversões (GA4, Google Ads e pixel da Meta). Fica desligada até a DULAR mandar os IDs; com eles,
// o assets/medicao.js só carrega as ferramentas depois do "Aceitar todos" do aviso de cookies. Nunca roda na prévia nem no portal.
// Variáveis: GA4_ID (G-...), GADS_ID (AW-...), GADS_ROTULO_CADASTRO, GADS_ROTULO_WHATSAPP, GADS_ROTULO_CONTATO e META_PIXEL_ID.
const soId = (v, re) => (re.test(v || "") ? v : "");
const ROTULO_ADS = /^[A-Za-z0-9_-]{6,40}$/;
const MEDICAO = {
  ga4: soId(process.env.GA4_ID, /^G-[A-Z0-9]{4,16}$/),
  ads: soId(process.env.GADS_ID, /^AW-\d{6,14}$/),
  adsCadastro: soId(process.env.GADS_ROTULO_CADASTRO, ROTULO_ADS),
  adsWhats: soId(process.env.GADS_ROTULO_WHATSAPP, ROTULO_ADS),
  adsContato: soId(process.env.GADS_ROTULO_CONTATO, ROTULO_ADS),
  pixel: soId(process.env.META_PIXEL_ID, /^\d{10,20}$/),
};
for (const [k, v] of Object.entries({ GA4_ID: "ga4", GADS_ID: "ads", META_PIXEL_ID: "pixel" }))
  if (process.env[k] && !MEDICAO[v]) throw new Error(`${k} fora do formato esperado: confira o valor.`);
const MEDICAO_LIGADA = !PREVIA && Boolean(MEDICAO.ga4 || MEDICAO.ads || MEDICAO.pixel);
const ANUNCIOS = MEDICAO_LIGADA && Boolean(MEDICAO.ads || MEDICAO.pixel);
// A fonte dos títulos (Fraunces) vai junto com o site, em assets/fontes/fraunces.woff2: nada é pedido ao Google Fonts.
const FRAUNCES = { principal: "fraunces.woff2" };
// Mapa de ruas da página "Onde encontrar": endereço dos dados (formato TileJSON, esquema OpenMapTiles). Vazio desliga e fica só o mapa de base do próprio site.
const MAPA_RUAS = process.env.MAPA_RUAS ?? "https://tiles.openfreemap.org/planet";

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
// Pontos de venda do mapa (ferramentas/lojas.py): { lojas, cidades, uf, c: [[cidade, UF, lat, lon, quantidade, [[loja, quantas]], código IBGE]] }.
const LOJAS = JSON.parse(await readFile("assets/lojas.json", "utf8"));
const PONTOS = Math.floor(LOJAS.lojas / 100) * 100;       // "mais de 1.500 pontos de venda"
const chave = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function pagina({ caminho, titulo, descricao, corpo, nav = "", schema = null, lp = false, robots = "", scripts = [], trilha = null, portal = false, imagem = null }) {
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
<meta property="og:image" content="${SITE_URL}${imagem ? imagem.src : "/assets/og.jpg"}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${e(imagem ? imagem.alt : "Produtos de limpeza DULAR: amaciante, água sanitária, limpa tudo e desinfetante")}">
<meta name="twitter:card" content="summary_large_image">
${["700", "300", "400", "500"].map((w) => `<link rel="preload" href="/assets/fontes/poppins-${w}.woff" as="font" type="font/woff" crossorigin>`).join("\n")}
${caminho === "/" || lp || portal ? "" : `<link rel="preload" href="/assets/fontes/${FRAUNCES.principal}" as="font" type="font/woff2" crossorigin>`}
<link rel="stylesheet" href="/assets/site.css">${portal || PREVIA ? '\n<link rel="stylesheet" href="/assets/portal.css">' : ""}
<meta name="theme-color" content="${portal ? "#072C78" : "#0A3FA8"}">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">${caminho === "/" ? VERIFICACOES : ""}
${portal ? "" : `<script>(function(d){var m=window.matchMedia,c=m("(prefers-reduced-motion: reduce)").matches,f=m("(hover: hover) and (pointer: fine)").matches,w=window.innerWidth;d.className="js"+(c?"":" cenas");d.setAttribute("data-formato",w<700?"celular":(w<1100||!f||window.innerHeight<600)?"tablet":"computador");})(document.documentElement);</script>`}
${estruturados.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join("\n")}
</head>
<body${lp ? ' class="lp"' : portal ? ' class="portal-pg"' : ""}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${portal ? "" : `<div class="cookies" id="cookies" role="dialog" aria-label="Aviso de cookies" hidden>
  <span><b style="font-weight:500">Sua privacidade importa.</b> Usamos recursos essenciais para o site funcionar e, com o seu consentimento, cookies de análise${ANUNCIOS ? " e de anúncios" : ""} para medir as visitas${ANUNCIOS ? ", medir os resultados dos anúncios" : ""} e melhorar a sua experiência. Saiba mais na <a href="/privacidade/">política de privacidade</a>.</span>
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
      ${item("/onde-encontrar/", "Onde encontrar", "onde")}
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
  <div class="wrap rodape-topo">
    <div class="rodape-marca"><div class="rodape-selo"><img src="/assets/logo-branca.svg" alt="DULAR Produtos de Limpeza" width="151" height="88" loading="lazy"><p>Desde 1988 na casa dos mineiros.</p></div>${redes()}</div>
    <nav class="rodape-links" aria-label="Mapa do site"><a href="/produtos/">Produtos</a><a href="/onde-encontrar/">Onde encontrar</a><a href="/nossa-historia/">Nossa História</a><a href="/dular-responde/">Dular Responde</a><a href="/trabalhe-conosco/">Trabalhe Conosco</a><a href="/contato/">Contato e SAC</a><a href="/seja-distribuidor/">Seja distribuidor</a><a href="/biblioteca-tecnica/">Biblioteca técnica</a><a href="/representante/">Área do Representante</a></nav>
    <div class="rodape-contato">
      <p class="rodape-fones">${FONES.map(([n, t]) => `<a class="fone" href="tel:${t}">${n}</a>`).join("")}</p>
      ${WHATS ? `<p><a href="https://wa.me/${WHATS}" target="_blank" rel="noopener noreferrer">WhatsApp ${WHATS_FMT}</a></p>` : ""}<p><a href="mailto:sac@dularlimpeza.com.br">sac@dularlimpeza.com.br</a></p>
    </div>
  </div>
  <div class="wrap rodape-fim">
    <span>LS Produtos de Limpeza Ltda, CNPJ 34.807.607/0001-08. Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG, CEP 33.830-123.</span>
    <span class="rodape-legal"><a href="/privacidade/">Privacidade e cookies</a><a href="/termos/">Termos de uso</a></span>
    <span class="rodape-credito">Desenvolvido pela Meridian · <a href="https://www.meridianstudio.com.br" target="_blank" rel="noopener">meridianstudio.com.br</a></span>
  </div>
  <div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div>
</footer>`}
${portal ? "" : `<div class="busca-tela" id="busca" role="dialog" aria-modal="true" aria-label="Buscar produtos" hidden>
  <div class="busca-caixa"><div class="busca-linha">${ICONE.lupa}<input type="search" id="busca-campo" placeholder="O que você procura?" aria-label="Buscar produtos" autocomplete="off"><button type="button" class="busca-fechar" aria-label="Fechar a busca">✕</button></div><ul id="busca-lista"></ul></div>
</div>`}
${WHATS && !portal ? `<a class="zap" href="https://wa.me/${WHATS}" target="_blank" rel="noopener noreferrer" aria-label="Falar com a DULAR no WhatsApp">${ICONE.conversa}<span>WhatsApp</span></a>` : ""}

<script type="application/json" id="dular-cfg">${json(portal && !PREVIA ? { url: SUPABASE_URL, chave: SUPABASE_KEY } : { url: SUPABASE_URL, chave: SUPABASE_KEY, produtos: BUSCA, whats: WHATS, fone: FONES[0], mapa: { ruas: MAPA_RUAS }, ...(PREVIA ? { catalogo: CATALOGO } : {}), ...(MEDICAO_LIGADA ? { medicao: MEDICAO } : {}) })}</script>
${portal && !PREVIA ? "" : `<script src="/assets/site.js" defer></script>
<script src="/assets/imersao.js" defer></script>${MEDICAO_LIGADA ? '\n<script src="/assets/medicao.js" defer></script>' : ""}`}
${(PREVIA ? ["produtos", "mapa", "portal-demo", "portal", "portal-telas", "visualizador", "revenda"] : scripts).map((nome) => `<script src="/assets/${nome}.js" defer></script>`).join("\n")}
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
// Grupo de caixas de marcar com o mesmo nome: o envio junta as escolhas em um texto ("Produção, Qualidade") e exige pelo menos uma.
// Áreas de uma fábrica de produtos de limpeza com centro de distribuição e transporte próprios. A mesma lista está na
// regra do banco (banco/referencia/06_trabalhe_areas_completas.sql): mudar nos dois lugares. Nenhum nome leva vírgula.
const AREAS_TRABALHE = ["Produção e envase", "Manutenção", "Qualidade e laboratório", "Desenvolvimento de produtos", "Almoxarifado e estoque", "Logística e expedição", "Transporte e motoristas", "Compras e suprimentos", "Comercial e vendas", "Representação comercial", "Marketing e trade marketing", "Atendimento ao cliente (SAC)", "Financeiro", "Contabilidade e fiscal", "Recursos humanos", "Administrativo", "Tecnologia da informação", "Segurança do trabalho e meio ambiente", "Serviços gerais e portaria", "Outra"];
const opcoesMarcar = (id, rotulo, nome, opcoes, dica = "") => `<fieldset class="campo inteiro grupo-opcoes" id="${id}" data-pelo-menos-um="${e(nome)}"${dica ? ` aria-describedby="${id}-dica"` : ""}><legend>${e(rotulo)}</legend>${dica ? `<p class="mini" id="${id}-dica">${e(dica)}</p>` : ""}<div class="opcoes">${opcoes.map((o, k) => `<label for="${id}-${k}"><input type="checkbox" name="${e(nome)}" value="${e(o)}" id="${id}-${k}"> <span>${e(o)}</span></label>`).join("")}</div></fieldset>`;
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
const WHATS_FMT = WHATS.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
const FONES = [["(31) 3627-8199", "+553136278199"], ["(31) 3627-7958", "+553136277958"]];
// Redes sociais do rodapé. Os endereços vêm de variáveis de ambiente; sem endereço confirmado, o ícone aparece sem link.
const REDES = [
  { id: "facebook", nome: "Facebook", icone: "facebook-f", url: process.env.URL_FACEBOOK || "" },
  { id: "instagram", nome: "Instagram", icone: "instagram", url: process.env.URL_INSTAGRAM ?? "https://www.instagram.com/dularlimpeza/" },
  { id: "linkedin", nome: "LinkedIn", icone: "linkedin-in", url: process.env.URL_LINKEDIN || "" },
  { id: "tiktok", nome: "TikTok", icone: "tiktok", url: process.env.URL_TIKTOK || "" },
];
for (const r of REDES) r.svg = (await readFile(`assets/redes/${r.icone}.svg`, "utf8")).trim().replace("<svg ", '<svg aria-hidden="true" focusable="false" width="20" height="20" ');
const redes = () => `<div class="redes">${REDES.filter((r) => r.url || PREVIA).map((r) => r.url
  ? `<a class="rede" href="${e(r.url)}" target="_blank" rel="noopener noreferrer" aria-label="DULAR no ${r.nome}" title="${r.nome}">${r.svg}</a>`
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
// Etapas e pontos de conferência da qualidade como a DULAR descreveu em 11/12/2026:
// Recebimento, Qualidade, Manipulação, Qualidade, Envase, Qualidade, Armazenamento, Qualidade, Expedição, Distribuição, Cliente.
const JORNADA = [
  ["Recebimento", "Matérias-primas e embalagens chegam à fábrica.", true],
  ["Manipulação", "Cada fórmula é preparada nos tanques.", true],
  ["Envase", "Os frascos são cheios, tampados e rotulados.", true],
  ["Armazenamento", "Os produtos prontos aguardam no centro de distribuição.", true],
  ["Expedição", "Os pedidos são separados e carregados.", false],
  ["Distribuição", "A frota própria leva a carga até o distribuidor e o mercado.", false],
  ["Cliente", "O produto chega à prateleira e, de lá, à sua casa.", false],
];
// Dular Responde: respostas tiradas dos rótulos e das fichas de segurança.
const RESPONDE = [
  ["Posso misturar água sanitária com outros produtos?", "Não. A mistura com ácidos ou com produtos à base de amônia produz gases tóxicos. Use cada produto sozinho e siga as instruções do rótulo."],
  ["Como diluir a água sanitária para a limpeza geral?", "Dilua 200 ml para cada 5 litros de água. Aplique e, se necessário, deixe agir por 15 minutos. Enxágue em seguida."],
  ["Posso usar água sanitária em roupa colorida?", "Não. O rótulo orienta não usar em roupas coloridas nem em tecidos de seda, lã, couro, lycra e acetinados."],
  ["O Limpa Alumínio pode ser usado em inox?", "Não. O rótulo orienta não usar sobre metais ferrosos, inox ou superfícies pintadas, nem em superfícies aquecidas."],
  ["Como tirar marca de fritura da panela de alumínio?", "Aplique o Limpa Alumínio direto no recipiente, deixe agir por alguns minutos, enxágue e lave de novo com detergente. Use luvas."],
  ["Onde coloco o amaciante na máquina?", "No compartimento de amaciante da lavadora ou no último enxágue, na medida indicada no rótulo. Não aplique direto sobre as roupas."],
  ["Como guardar os produtos de limpeza?", "Na embalagem original, fechada, em local fresco e protegido do sol e do calor, fora do alcance de crianças e animais domésticos. Não reutilize a embalagem vazia para outros fins."],
  ["O que fazer se o produto atingir os olhos ou for ingerido?", "Se atingir os olhos ou a pele, lave imediatamente com água em abundância. Em caso de ingestão, não provoque vômito e procure o Centro de Informação e Assistência Toxicológica (CIAT) ou um médico, levando a embalagem ou o rótulo. O telefone do CIAT consta no rótulo."],
  ["Onde encontro o lote e a validade?", "O lote e a data de fabricação vêm impressos no frasco ou no rótulo. O prazo de validade, contado a partir da fabricação, também está no rótulo. Tenha esses dados em mãos ao falar com o SAC."],
  ["Onde encontro a ficha de segurança de um produto?", 'Na <a href="/biblioteca-tecnica/">biblioteca técnica</a> do site você encontra a FDS (Ficha com Dados de Segurança) dos produtos e, quando disponível, a ficha técnica e o número de registro ou de notificação na Anvisa/MS. Os documentos de cada um também aparecem na página do produto.'],
];
const ic = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONE = {
  conversa: ic('<path d="M21 12a8 8 0 0 1-11.800 7L4 20l1.200-4.500A8 8 0 1 1 21 12z"/>'),
  lupa: ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.300-4.300"/>'),
  tudo: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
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
  return `<section class="capa-c" data-cena="capa"><div class="capa-pin">
  <div class="wrap capa-grade">
    <div class="capa-txt">
      <div class="chave" role="group" aria-label="Escolha o seu perfil"><button type="button" data-publico="casa" aria-pressed="true">Para sua casa</button><button type="button" data-publico="negocio" aria-pressed="false">Para o seu negócio</button></div>
      <h1><span data-so="casa" data-palavras>A casa bem cuidada tem uma marca.</span> <span data-so="negocio" data-palavras hidden>Da nossa fábrica para a sua gôndola.</span></h1>
      <p class="lead"><span data-so="casa">Produtos de limpeza feitos em Minas para o dia a dia da sua família.</span> <span data-so="negocio" hidden>Indústria mineira com fábrica, centro de distribuição e frota próprios. Desde 1988.</span></p>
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
${(() => {
    // Destaque dos amaciantes: arrastar para o lado troca o modelo (Concentrado em lançamento primeiro, depois as quatro fragrâncias de 2 L).
    const conc = por("amaciante-concentrado"), trad = por("amaciante-de-roupas");
    const modelos = [
      ...(conc ? [["amaciante-concentrado-sublime", "Sublime", "Concentrado Sublime, 1 L"], ["amaciante-concentrado-petalas-de-verao", "Pétalas de Verão", "Concentrado Pétalas de Verão, 1 L"]].map(([f, n, leg]) => ({ f, n, leg, g: "conc" })) : []),
      ...(trad ? [["amaciante-de-roupas", "Azul Intenso"], ["amaciante-carinho", "Carinho"], ["amaciante-encanto", "Encanto"], ["amaciante-tradicional", "Tradicional"]].map(([f, n]) => ({ f, n, leg: `${n}, 2 L`, g: "trad" })) : []),
    ].filter((m) => FOTOS[m.f]);
    if (!modelos.length) return "";
    const estado = (g, olho, titulo, texto, href, botao) => `<div class="dc-estado" data-estado="${g}"${modelos[0].g === g ? "" : " hidden"}>
    <p class="eyebrow">${olho}</p>
    <h2>${titulo}</h2>
    <p>${texto}</p>
    <div class="acoes"><a class="btn sol" href="${href}">${botao}</a><a class="btn claro" href="/onde-encontrar/">Onde encontrar</a></div>
  </div>`;
    return `<section class="destaque-c" data-grupo="casa"><div class="wrap">
  <div class="dc-txt" data-rev>
  ${conc ? estado("conc", "Lançamento", "Amaciante Concentrado. 1 litro rende 4 litros.", "Meia tampa basta para uma lavagem em máquinas de 6 a 8 kg.", "/produtos/amaciante-concentrado/", "Conhecer o Concentrado") : ""}
  ${trad ? estado("trad", "Amaciante de Roupas", "Roupa macia e perfumada, em quatro fragrâncias.", "Com cápsulas de perfume, em embalagens de 2 e 5 litros.", "/produtos/amaciante-de-roupas/", "Ver as fragrâncias") : ""}
    <div class="dc-chips" role="group" aria-label="Escolha o modelo">${modelos.map((m, i) => `<button type="button" data-modelo="${i}" aria-pressed="${i === 0}">${e(m.n)}</button>`).join("")}</div>
  </div>
  <div class="dc-img" data-rev data-modelos>
    <div class="dc-trilho" tabindex="0" role="region" aria-roledescription="carrossel" aria-label="Modelos de amaciante DULAR">
      ${modelos.map((m, i) => `<figure class="dc-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${modelos.length}: ${e(m.leg)}" data-grupo="${m.g}" data-nome="${e(m.leg)}">${foto(m.f, `Amaciante ${m.leg}`, i === 0 ? vt("amaciante-concentrado") : "").replace(i === 0 ? ' loading="lazy"' : "\u0000", "")}</figure>`).join("")}
    </div>
    <div class="dc-nav"><button type="button" class="dc-seta" data-passo="-1" aria-label="Modelo anterior">←</button><span class="dc-nome" aria-live="polite">${e(modelos[0].leg)}</span><button type="button" class="dc-seta" data-passo="1" aria-label="Próximo modelo">→</button></div>
    <p class="dc-dica" aria-hidden="true">Arraste para o lado para ver os outros modelos</p>
  </div>
</div></section>
`;
  })()}
<section class="linhas-c" data-grupo="casa"><div class="wrap">
  <div class="cab" data-rev><div><h2 data-palavras>Tudo para a limpeza da casa, em seis linhas.</h2><p>Escolha a linha para ver todos os produtos dela.</p></div><a class="btn vazado" href="/produtos/">Ver o catálogo completo</a></div>
  <div class="lc-grade">
    ${LINHAS.map((l) => { const n = produtos.filter((p) => p.cat === l.nome).length; if (!n) return ""; const chefe = por(l.chefe);
      return `<a class="lc t-${l.cor}${chefe && FOTOS[chefe.slug] && FOTOS[chefe.slug][0] > FOTOS[chefe.slug][1] ? " deitada" : ""}" href="/produtos/#${l.id}" data-rev><span class="lc-tx"><b>${e(l.nome)}</b><small>${n} ${n === 1 ? "produto" : "produtos"}</small></span><span class="lc-sol" aria-hidden="true"></span>${chefe ? foto(chefe.slug, "") : ""}<span class="lc-seta" aria-hidden="true">→</span></a>`; }).join("")}
  </div>
</div></section>
<section class="fabrica-c" data-grupo="negocio"><div class="wrap">
  <div class="fc-txt" data-rev>
    <h2 data-palavras>Fábrica própria em Minas, desde 1988.</h2>
    <p>Produção, centro de distribuição e frota ficam em Ribeirão das Neves, na Grande BH. É assim que a DULAR chega às casas e às lojas de Minas Gerais e do Espírito Santo.</p>
    <div class="acoes"><a class="btn cheio" href="/onde-encontrar/">Tem DULAR na minha cidade?</a><a class="btn vazado" href="/nossa-historia/">Conhecer a nossa história</a></div>
  </div>
  <div class="forca-nums">
    <div><b data-conta="1988" data-cru>1988</b><span>Início da nossa história</span></div>
    <div><b data-conta="${PONTOS}" data-suf="+">${numero(PONTOS)}+</b><span>Pontos de venda</span></div>
    <div><b data-conta="${LOJAS.cidades}">${LOJAS.cidades}</b><span>Cidades em Minas e no Espírito Santo</span></div>
    <div><b data-conta="${produtos.length}">${produtos.length}</b><span>Produtos no catálogo</span></div>
  </div>
</div></section>
<section class="b2b-c" data-grupo="negocio"><div class="wrap">
  <div class="cab" data-rev><div><h2>Leve a DULAR para a sua loja.</h2><p>Três passos para começar a comprar direto da indústria.</p></div><a class="btn cheio" href="/contato/#comercial">Falar com o comercial</a></div>
  <ol class="passos">
    <li data-rev><b>Conte sobre o seu negócio</b>Fale com o comercial e informe a sua cidade e o tipo de loja.</li>
    <li data-rev><b>Receba as condições</b>O representante da sua região passa o pedido mínimo, a tabela e o prazo de entrega direto para você.</li>
    <li data-rev><b>Faça o primeiro pedido</b>Um representante acompanha o pedido e as reposições seguintes.</li>
  </ol>
</div></section>
<section class="duvidas responde-c"><div class="wrap duvidas-grade">
  <div data-rev><p class="eyebrow verm">Dular Responde</p><h2>Dúvida na hora de usar? O rótulo responde.</h2><p>As perguntas mais comuns sobre mistura, diluição e uso dos produtos.</p><a class="btn vazado" href="/dular-responde/">Ver todas as respostas</a></div>
  ${faq(RESPONDE.slice(0, 3))}
</div></section>`;
}

const responde = () => `<section class="pg-topo"><div class="wrap">
  <h1>Dúvidas sobre o uso dos produtos DULAR.</h1>
  <p class="lead">O Dular Responde reúne respostas curtas sobre o uso seguro de cada produto, conferidas com os rótulos e as fichas de segurança.</p>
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

// ---------- Onde encontrar: localizador de pontos de venda com mapa ----------
const pontosDe = (n) => n === 1 ? "1 ponto de venda" : `${numero(n)} pontos de venda`;
const ondeEncontrar = () => `<section class="pg-topo curto"><div class="wrap">
  <h1>Onde comprar produtos DULAR.</h1>
  <p class="lead">Busque a sua cidade ou o seu CEP e veja no mapa os pontos de venda mais próximos. São mais de ${numero(PONTOS)} lojas em ${LOJAS.cidades} cidades de Minas Gerais e do Espírito Santo.</p>
</div></section>
<section class="loc" data-loc><div class="loc-grade">
  <div class="loc-busca-caixa">
    <form class="loc-busca" data-loc-busca role="search" novalidate>
      <label for="loc-campo">Sua cidade ou CEP</label>
      <div class="loc-linha"><input id="loc-campo" name="onde" type="search" autocomplete="off" enterkeyhint="search" placeholder="Ex.: Contagem" maxlength="60" aria-describedby="loc-ajuda"><button class="btn azul" type="submit">Buscar</button></div>
      <p class="mini" id="loc-ajuda">O CEP serve só para achar a sua região. Ele não fica guardado.</p>
    </form>
    <p class="loc-resumo" id="loc-resumo" role="status" aria-live="polite">${LOJAS.cidades} cidades com DULAR, das que têm mais pontos de venda para as que têm menos.</p>
  </div>
  <div class="loc-mapa">
    <div class="loc-tela" id="loc-mapa" role="region" aria-label="Mapa dos pontos de venda da DULAR em Minas Gerais e no Espírito Santo"></div>
    <p class="loc-aviso" hidden></p>
    <div class="loc-ctrl" role="group" aria-label="Controles do mapa"><button type="button" data-zoom="+" aria-label="Aproximar o mapa">+</button><button type="button" data-zoom="-" aria-label="Afastar o mapa">−</button><button type="button" data-zoom="casa" aria-label="Ver Minas Gerais e o Espírito Santo inteiros">${ICONE.tudo}</button></div>
    <noscript><p class="loc-aviso">O mapa precisa de JavaScript. A lista de cidades funciona sem ele.</p></noscript>
  </div>
  <div class="loc-resultados" data-vista="lista">
    <ol class="loc-lista" id="loc-lista">${LOJAS.c.map((c) => `<li data-chave="${e(chave(c[0]))}"><button type="button" data-id="${c[6]}"><b>${e(c[0])}</b><span>${c[1]}</span><small>${pontosDe(c[4])}</small></button></li>`).join("")}</ol>
    <button type="button" class="btn vazado loc-mais" data-loc-mais>Ver as ${LOJAS.cidades} cidades</button>
    <div class="loc-detalhe" id="loc-detalhe" hidden></div>
  </div>
</div>
<p class="wrap loc-legenda"><span><i></i>Cada círculo é uma cidade com DULAR. O número é a quantidade de pontos de venda.</span><span>Arraste para mover o mapa. Para aproximar, use a rolagem do mouse, os dedos ou os botões.</span></p>
</section>
<section class="chamada"><div class="wrap" data-rev>
  <h2>Não achou a sua cidade?</h2>
  <p>Fale com a DULAR: indicamos onde comprar na sua região. Para lojas e distribuidores, o representante da região passa o pedido mínimo, a tabela e o prazo de entrega.</p>
  <div class="acoes"><a class="btn azul" href="/contato/">Falar com a DULAR</a><a class="btn linha-escura" href="/contato/#comercial">Sou lojista</a></div>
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
    return `<a class="pr-item" href="/produtos/${e(p.slug)}/#explorador"><span class="pr-foto${f && FOTOS[f] && FOTOS[f][0] > FOTOS[f][1] ? " deitada" : ""}" data-px="${(k % 2 ? 0.04 : -0.04).toFixed(2)}">${f ? img(f, `${p.nome} DULAR`, vt ? ` style="view-transition-name:p-${p.slug}"` : "") : `<span class="sem">Foto em produção</span>`}</span><b>${e(p.nome)}</b><small>${e(curto(p))}</small></a>`;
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
  <p class="atalho-docs">Procura a FDS (antiga FISPQ), a ficha técnica ou o registro na Anvisa? <a href="/biblioteca-tecnica/">Abra a biblioteca técnica</a>.</p>
</div></section>
${explorador(produtos)}`;
}

function produto(p, produtos = []) {
  const l = linhaDe(p), vars = VARIANTES[p.slug] || [], docs = DOCS[p.slug] || [], amb = ambientesDe(p.slug), t = p.tec || {};
  const f0 = vars[0] ? vars[0].f : fotoDe(p);
  // Foto deitada (saco de lixo): fica no meio do palco e pode ser mais larga.
  const deitada = (f) => FOTOS[f] && FOTOS[f][0] > FOTOS[f][1];
  const altVar = (v) => `${p.nome} DULAR${v && rotVar(v) ? ", " + rotVar(v) : ""}`;
  const fotoPrincipal = (f, v) => img(f, altVar(v), ` fetchpriority="high" data-foto style="view-transition-name:p-${p.slug}"`).replace(' loading="lazy"', "");
  // Com mais de um modelo, a própria foto grande desliza para o lado (arrastar, tocar e deslizar ou setas).
  const principal = vars.length > 1
    ? `<div class="pp-trilho" data-trilho tabindex="0" role="region" aria-roledescription="carrossel" aria-label="Modelos de ${e(p.nome)}. Arraste para o lado ou use as setas.">${vars.map((v, i) => `<figure class="pp-slide${deitada(v.f) ? " deitada" : ""}" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${vars.length}: ${e(rotVar(v))}" data-slide="${v.f}" data-rot="${e(rotVar(v))}">${i === 0 ? fotoPrincipal(v.f, v) : img(v.f, altVar(v))}</figure>`).join("")}</div>`
    : f0 ? fotoPrincipal(f0, vars[0])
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
  ${docs.length ? `<ul class="pp-lista-docs">${docs.map((d) => `<li class="doc"><span><b>${e(d.titulo)}</b><small>PDF, ${peso(d.kb)}</small></span><div class="doc-acoes"><button type="button" class="tag ver" data-ver="/assets/docs/${d.arq}" data-titulo="${e(d.titulo)}, ${e(p.nome)}">Visualizar<span class="so-leitor">: ${e(d.titulo)}, ${e(p.nome)}</span></button><a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc>Baixar PDF<span class="so-leitor">: ${e(d.titulo)}, ${e(p.nome)}</span></a></div></li>`).join("")}</ul>` : `<p class="nota">Os documentos deste produto são enviados sob consulta. <a href="/contato/">Peça pelo formulário de contato</a>.</p>`}
  <p class="nota" style="margin-top:16px">Os documentos de todos os produtos ficam juntos na <a href="/biblioteca-tecnica/">biblioteca técnica</a>.</p>
</div></section>`;
  const video = existsSync(`assets/video/${p.slug}.mp4`)
    ? `<section class="video-produto"><div class="wrap"><h2>${e(p.nome)} em vídeo.</h2><video controls playsinline preload="metadata"${existsSync(`assets/video/${p.slug}.jpg`) ? ` poster="/assets/video/${p.slug}.jpg"` : ""}><source src="/assets/video/${p.slug}.mp4" type="video/mp4"></video></div></section>`
    : soPrevia(`<section class="video-produto" data-so-previa hidden><div class="wrap"><h2>${e(p.nome)} em vídeo.</h2><div class="video-vaga"><span>▶</span><p>Espaço reservado para o vídeo do produto. Este bloco só aparece na prévia e some do site enquanto não houver vídeo.</p></div></div></section>`);
  return `${explorador(produtos, p)}
<div class="sub-barra" data-sub><div class="wrap"><b>${e(p.nome)}</b><span>${e(p.cat)}</span><button type="button" class="btn vazado" data-ir="explorador">Trocar produto</button><a class="btn cheio" href="/contato/#comercial">Falar com o comercial</a></div></div>
<section class="pp-capa t-${l.cor}">
  <div class="pp-capa-grade">
    <div class="pp-cab"><p class="eyebrow">${e(p.cat)}</p><h1>${e(p.nome)}</h1></div>
    <div class="pp-palco" data-tilt>${ANEIS}${BOLHAS}<span class="pp-arco" aria-hidden="true"></span><div class="pp-foto${vars.length <= 1 && deitada(f0) ? " deitada" : ""}" data-px="-0.04">${principal}</div>${vars.length > 1
      ? `<div class="pp-nav"><button type="button" class="pp-seta" data-passo="-1" aria-label="Modelo anterior" disabled>←</button><p class="pp-legenda" data-legenda aria-live="polite">${e(rotVar(vars[0]))}</p><button type="button" class="pp-seta" data-passo="1" aria-label="Próximo modelo">→</button></div><p class="pp-dica" aria-hidden="true">Arraste a foto para ver os outros modelos</p>`
      : `<p class="pp-legenda" data-legenda>${vars[0] && rotVar(vars[0]) ? e(rotVar(vars[0])) : ""}</p>`}${minis}</div>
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
    <td>${fds.length ? fds.map((d) => `<span class="doc-par"><button type="button" class="tag ver" data-ver="/assets/docs/${d.arq}" data-titulo="${e(p.fds)}, ${e(p.nome)}">Ver<span class="so-leitor"> a ${e(p.fds)} de ${e(p.nome)}</span></button><a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc><span class="so-leitor">Baixar a </span>${e(p.fds)} (PDF)<span class="so-leitor"> de ${e(p.nome)}</span></a></span>`).join(" ") : e(p.fds || "Sob consulta")}</td>
    <td>${ft.length ? ft.map((d) => `<span class="doc-par"><button type="button" class="tag ver" data-ver="/assets/docs/${d.arq}" data-titulo="Ficha técnica ${e(versao(d))}, ${e(p.nome)}">Ver<span class="so-leitor"> a ficha técnica ${e(versao(d))} de ${e(p.nome)}</span></button><a class="tag baixar" href="/assets/docs/${d.arq}" download data-doc><span class="so-leitor">Baixar a ficha técnica: </span>${e(versao(d))} (PDF)<span class="so-leitor"> de ${e(p.nome)}</span></a></span>`).join(" ") : "Sob consulta"}</td>
    <td>${e(p.reg && p.anvisa ? p.reg + " " + p.anvisa : p.reg || "Sob consulta")}</td></tr>`;
  });
  return `<section class="pg-topo"><div class="wrap">
  <h1>Fichas de segurança e fichas técnicas.</h1>
  <p class="lead">A Ficha com Dados de Segurança (FDS, antiga FISPQ), a ficha técnica e a situação na Anvisa de cada produto DULAR, em PDF, para compradores, fiscais e processos de licitação.</p>
</div></section>
<section><div class="wrap">
  <div class="cab"><div><h2>Documentos por produto.</h2><p>Busque pelo nome do produto ou pelo código da FDS.</p></div>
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
    <div class="mvv-card azul" data-rev><p class="eyebrow">Missão</p><p>Fabricar produtos de limpeza de qualidade, com o melhor custo-benefício e sustentabilidade.</p></div>
    <div class="mvv-card sol" data-rev><p class="eyebrow">Visão</p><p>Ser a marca mineira de limpeza mais lembrada e recomendada por quem cuida da casa e por quem abastece o varejo.</p></div>
  </div>
  <div class="cab" style="margin-top:56px" data-rev><div><h2>Os valores que guiam a DULAR.</h2></div></div>
  <div class="valores">
    <div data-rev><h3>Tradição</h3><p>Mais de 35 anos de história e confiança construída.</p></div>
    <div data-rev><h3>Cuidado com o lar</h3><p>A casa limpa como gesto de carinho com quem se ama.</p></div>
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
<section class="jornada" data-cena="jornada" id="do-tanque-a-gondola"><div class="j-pin">
  <div class="wrap j-topo"><h2>O caminho de cada produto, da fábrica até a sua casa.</h2></div>
  <div class="wrap j-via">
    <div class="j-linha" aria-hidden="true"><i class="j-fill"></i>${CAMINHAO}</div>
    <ol class="j-etapas">${JORNADA.map(([t, d, q], k) => `<li><span>0${k + 1}</span><h3>${t}</h3><p>${d}</p>${q ? `<em class="j-q">Conferência da qualidade</em>` : ""}</li>`).join("")}</ol>
  </div>
</div></section>
${soPrevia(`<section class="video-produto" data-so-previa hidden><div class="wrap"><h2>Gente DULAR: quem faz a marca todos os dias.</h2>${vaga("Gente DULAR.", "Espaço reservado para os retratos e as histórias da equipe, que entram depois da gravação de 18/12. Este bloco só aparece na prévia.")}</div></section>`)}
<section class="chamada"><div class="wrap" data-rev>
  <h2>Faça parte dessa história.</h2>
  <p>Revenda os produtos DULAR ou venha trabalhar com a gente.</p>
  <div class="acoes"><a class="btn azul" href="/contato/#comercial">Falar com o comercial</a><a class="btn linha-escura" href="/trabalhe-conosco/">Trabalhe Conosco</a></div>
</div></section>`;

const trabalhe = () => `<section class="pg-topo"><div class="wrap">
  <h1>Venha cuidar da casa de muita gente.</h1>
  <p class="lead">A DULAR fabrica produtos de limpeza em Ribeirão das Neves, na Grande Belo Horizonte. Se você quer crescer com a gente, envie o seu currículo.</p>
</div></section>
<section><div class="wrap duas">
  <div class="texto">
    <h2>Como funciona</h2>
    <ol class="lista-passos"><li>Você preenche o formulário e envia o seu currículo.</li><li>O seu cadastro fica guardado por até 12 meses.</li><li>Quando surgir uma vaga com o seu perfil, a DULAR entra em contato.</li></ol>
    <p class="mini">O currículo pode ser um arquivo PDF, DOC ou DOCX de até 5 MB, ou um link do Google Drive. Os seus dados são usados só para processos seletivos, conforme a <a href="/privacidade/">política de privacidade</a>.</p>
    <p>Prefere escrever? O e-mail do RH é <a href="mailto:rh@dularlimpeza.com.br">rh@dularlimpeza.com.br</a>.</p>
  </div>
  ${formulario("candidaturas", [
    campo("t-nome", "Nome completo", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
    campo("t-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
    campo("t-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
    campo("t-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
    campo("t-uf", "Estado", { nome: "uf", opcoes: UFS, auto: "address-level1" }),
    opcoesMarcar("t-area", "Áreas de interesse", "area", AREAS_TRABALHE, "Marque uma ou mais."),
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
  <div class="texto">
    <h2>Antes de escrever</h2>
    <p>Para dúvida ou reclamação sobre um produto, tenha a embalagem em mãos: o lote e a validade ficam impressos nela e ajudam a equipe a responder mais rápido.</p>
    <p class="mini">Em caso de ingestão ou contato do produto com os olhos, siga as orientações do rótulo e procure atendimento médico levando a embalagem.</p>
    <h2>Telefones e canais diretos</h2>
    <div class="ficha"><dl><dt>SAC</dt><dd>${FONES.map(([n, t]) => `<a href="tel:${t}">${n}</a>`).join(" e ")}</dd>${WHATS ? `<dt>WhatsApp</dt><dd><a href="https://wa.me/${WHATS}" target="_blank" rel="noopener noreferrer">${WHATS_FMT}</a></dd>` : ""}<dt>E-mail do SAC</dt><dd><a href="mailto:sac@dularlimpeza.com.br">sac@dularlimpeza.com.br</a></dd><dt>E-mail do comercial</dt><dd><a href="mailto:vendas@dularlimpeza.com.br">vendas@dularlimpeza.com.br</a></dd><dt>Horário</dt><dd>Comercial e SAC, das 7h10 às 16h24</dd><dt>Instagram</dt><dd><a href="https://www.instagram.com/dularlimpeza/" rel="noopener">@dularlimpeza</a></dd></dl></div>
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
  "O pedido mínimo não é divulgado no site. Ele depende da região e do perfil do negócio, e o representante da DULAR que atende a sua cidade passa o valor direto para você."
 ],
 [
  "Como recebo a tabela de preços?",
  "A tabela não fica no site: depois do cadastro, o representante da sua região envia a tabela de acordo com a sua região e o seu volume."
 ],
 [
  "A DULAR atende a minha cidade?",
  "A DULAR atende Minas Gerais e o Espírito Santo. Consulte a sua cidade no mapa desta página e envie o cadastro: o representante da região confirma o atendimento."
 ],
 [
  "Qual é o prazo de entrega?",
  "O prazo varia conforme a rota e é combinado com o representante da sua região. A DULAR entrega com frota própria em Minas Gerais e no Espírito Santo."
 ],
 [
  "Preciso informar o CNPJ para pedir a tabela?",
  "Não. No cadastro o CNPJ é opcional. As condições de compra são combinadas depois com o representante."
 ],
 [
  "Quais produtos posso revender?",
  "A linha completa: água sanitária, cloro, desinfetantes, lava roupas, amaciantes, detergente, limpa alumínio, limpadores, sabonetes líquidos e sacos de lixo."
 ],
 [
  "Tenho apoio para vender?",
  "Sim. O representante acompanha o primeiro pedido e as reposições, com os materiais de cada campanha da DULAR."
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
  <p class="lp-rodape-links"><a href="/">Conhecer o site da DULAR</a> <a href="/privacidade/">Privacidade e cookies</a> <a href="/termos/">Termos de uso</a> ${FONES.map(([n, t]) => `<a href="tel:${t}">${n}</a>`).join(" ")} <a href="mailto:vendas@dularlimpeza.com.br">vendas@dularlimpeza.com.br</a></p>
  <p class="rodape-credito">Desenvolvido pela Meridian · <a href="https://www.meridianstudio.com.br" target="_blank" rel="noopener">meridianstudio.com.br</a></p>
</div><div class="linhas" aria-hidden="true"><i></i><i></i><i></i></div></footer>
<a class="lp-fixo btn azul" href="#cadastro" data-lp-fixo>Pedir a tabela</a>`;
// ===== Seja distribuidor: landing page de captação =====
// Prova social só com dados reais: a base de pontos de venda (assets/lojas.json), o ano de fundação e o catálogo.
// Depoimentos de distribuidores só entram quando a DULAR enviar (com autorização); até lá o bloco aparece só na prévia.
const AREA = JSON.parse(await readFile("assets/mapa/area.json", "utf8"));
const SEDES = JSON.parse(await readFile("assets/mapa/sedes.json", "utf8")); // [nome, uf, lon, lat, ibge, nível]
const ANOS = new Date().getFullYear() - 1988;
const ATACADOS = Math.floor(LOJAS.c.reduce((t, c) => t + (c[5] || []).filter((l) => /distribuidora|atacad|atacarejo/i.test(l[0])).length, 0) / 10) * 10;
const MAPA_REV = (() => {
  const pts = AREA.features.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).flat(1)).flat(1);
  const lonMin = Math.min(...pts.map((p) => p[0])), lonMax = Math.max(...pts.map((p) => p[0]));
  const latMin = Math.min(...pts.map((p) => p[1])), latMax = Math.max(...pts.map((p) => p[1]));
  const cos = Math.cos((((latMin + latMax) / 2) * Math.PI) / 180), L = 600, esc = L / ((lonMax - lonMin) * cos), A = Math.ceil((latMax - latMin) * esc);
  const xy = (lon, lat) => [+((lon - lonMin) * cos * esc).toFixed(1), +((latMax - lat) * esc).toFixed(1)];
  const contorno = AREA.features.map((f) => `<path class="rev-uf rev-${e(f.properties.uf.toLowerCase())}" d="${(f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).flatMap((poli) => poli.map((anel) => "M" + anel.map((p) => xy(p[0], p[1]).join(",")).join("L") + "Z")).join("")}"/>`).join("");
  const raio = (n) => +(3.2 + Math.sqrt(n) * 0.82).toFixed(1);
  const bolas = [...LOJAS.c].sort((a, b) => b[4] - a[4]).map((c) => { const [x, y] = xy(c[3], c[2]); return `<circle cx="${x}" cy="${y}" r="${raio(c[4])}" data-ibge="${c[6]}"/>`; }).join("");
  const neves = SEDES.find((c) => c[4] === 3154606), [fx, fy] = xy(neves[2], neves[3]);
  const svg = `<svg class="rev-mapa" viewBox="0 0 ${L} ${A}" role="img" aria-labelledby="rev-mapa-t" data-lon0="${lonMin}" data-lat0="${latMax}" data-cos="${cos.toFixed(5)}" data-esc="${esc.toFixed(3)}">
<title id="rev-mapa-t">Mapa de Minas Gerais e do Espírito Santo com as ${LOJAS.cidades} cidades que têm pontos de venda DULAR</title>
<g class="rev-contorno">${contorno}</g><g class="rev-bolas">${bolas}</g>
<g class="rev-fabrica" transform="translate(${fx} ${fy})"><circle r="7"/><circle r="2.6" class="miolo"/><text x="11" y="-9">Fábrica</text></g>
<g class="rev-alvo" hidden><circle r="13"/><circle r="4" class="miolo"/></g>
</svg>`;
  const porIbge = new Map(LOJAS.c.map((c) => [c[6], c[4]]));
  const cidades = SEDES.map((c) => [c[0], c[1], c[2], c[3], c[4], porIbge.get(c[4]) || 0]);
  return { svg, cidades };
})();
const parceiro = (produtos) => {
  const linhas = LINHAS.map((l) => ({ ...l, itens: produtos.filter((p) => p.cat === l.nome) })).filter((l) => l.itens.length);
  const zap = (txt) => (WHATS ? `https://wa.me/${WHATS}?text=${encodeURIComponent(txt)}` : "");
  return `<section class="lp-capa"><div class="wrap lp-capa-grade">
  <div class="lp-capa-tx">
    <h1>Revenda a marca de limpeza que Minas já conhece.</h1>
    <p class="lp-lead">${produtos.length} produtos em ${linhas.length} linhas, de fábrica própria em Ribeirão das Neves desde 1988. Envie o cadastro e o representante da sua região retorna com a tabela, o pedido mínimo e o prazo de entrega para a sua cidade.</p>
    <ul class="lp-selos" aria-label="A DULAR em números">
      <li><b>${ANOS} anos</b> de fábrica</li>
      <li><b>+${numero(PONTOS)}</b> pontos de venda</li>
      <li><b>${LOJAS.cidades}</b> cidades em MG e ES</li>
    </ul>
    ${WHATS ? `<p class="lp-alt">Prefere conversar agora? <a href="${zap("Olá! Quero revender DULAR na minha região.")}" target="_blank" rel="noopener noreferrer">Chame o comercial no WhatsApp</a></p>` : ""}
  </div>
  <div class="lp-form" id="cadastro">
    <h2>Peça a tabela da sua região</h2>
    <p>Leva um minuto. O representante retorna pelo telefone ou e-mail informado.</p>
    ${formulario("parceiros_leads", [
      campo("d-nome", "Nome", { nome: "nome", obrigatorio: true, max: 120, auto: "name" }),
      campo("d-tel", "Telefone ou WhatsApp", { nome: "telefone", tipo: "tel", obrigatorio: true, max: 30, auto: "tel" }),
      campo("d-empresa", "Empresa", { nome: "empresa", obrigatorio: true, auto: "organization" }),
      campo("d-email", "E-mail", { nome: "email", tipo: "email", obrigatorio: true, auto: "email" }),
      campo("d-cidade", "Cidade", { nome: "cidade", obrigatorio: true, max: 120, auto: "address-level2" }),
      campo("d-uf", "Estado", { nome: "uf", obrigatorio: true, opcoes: UFS, auto: "address-level1" }),
      campo("d-perfil", "Perfil do negócio", { nome: "perfil", obrigatorio: true, inteiro: true, opcoes: ["Distribuidor", "Atacadista", "Atacarejo", "Rede de supermercados", "Mercado ou loja", "Representante comercial"] }),
      campo("d-cnpj", "CNPJ", { nome: "cnpj", max: 20 }),
      campo("d-msg", "Volume mensal estimado", { nome: "mensagem", max: 300 }),
    ], "Pedir a tabela", " data-origem")}
    <p class="lp-garantia">Seus dados são usados só para este retorno comercial. A tabela não é divulgada no site.</p>
  </div>
</div>
<div class="lp-prateleira" aria-hidden="true">${LP_MIX.filter((f) => FOTOS[f]).map((f) => img(f, "")).join("")}</div>
</section>
<section class="lp-prova"><div class="wrap lp-prova-grade">
  <div>
    <h2 class="lp-frase">A DULAR já está na prateleira de ${LOJAS.cidades} cidades.</h2>
    <p>Dos supermercados de rede às mercearias de bairro${ATACADOS >= 50 ? `, passando por mais de ${numero(ATACADOS)} distribuidoras e atacados` : ""}.</p>
  </div>
  <div class="forca-nums lp-nums">
    <div><b data-conta="1988" data-cru>1988</b><span>Fábrica própria em Ribeirão das Neves</span></div>
    <div><b data-conta="${PONTOS}" data-suf="+">${numero(PONTOS)}+</b><span>Pontos de venda em Minas e no Espírito Santo</span></div>
    <div><b data-conta="${LOJAS.cidades}">${LOJAS.cidades}</b><span>Cidades com DULAR</span></div>
    ${ATACADOS >= 50 ? `<div><b data-conta="${ATACADOS}" data-suf="+">${numero(ATACADOS)}+</b><span>Distribuidoras e atacados entre os clientes</span></div>` : `<div><b data-conta="${produtos.length}">${produtos.length}</b><span>Produtos em ${linhas.length} linhas</span></div>`}
  </div>
</div></section>
<section class="lp-cobertura" id="sua-cidade"><div class="wrap lp-cob-grade">
  <div class="lp-cob-tx">
    <h2>A DULAR já vende na sua cidade?</h2>
    <p>Digite a cidade e veja quantos pontos de venda já trabalham com a marca. Onde a DULAR já está, o consumidor procura. Onde ainda não chegou, a sua loja sai na frente.</p>
    <form class="rev-busca" data-rev-busca role="search" novalidate>
      <label for="rev-cidade">Cidade</label>
      <div class="rev-linha"><input id="rev-cidade" name="cidade" list="rev-lista" autocomplete="off" placeholder="Ex.: Divinópolis" maxlength="60"><button class="btn azul" type="submit">Consultar</button></div>
      <datalist id="rev-lista"></datalist>
    </form>
    <div class="rev-resultado" role="status" aria-live="polite" data-rev-resultado hidden></div>
    <a class="btn sol rev-cta" href="#cadastro" data-rev-cta hidden>Quero revender na minha cidade</a>
  </div>
  <figure class="lp-cob-mapa">
    ${MAPA_REV.svg}
    <figcaption>Cada ponto é uma cidade com DULAR. Quanto maior o ponto, mais lojas na cidade.</figcaption>
  </figure>
</div></section>
<section class="lp-motivos"><div class="wrap lp-duas">
  <h2>Por que revender DULAR.</h2>
  <dl class="lp-ficha">
    <div><dt>Produto que volta para o carrinho</dt><dd>Água sanitária, desinfetante, amaciante e detergente estão na lista de compras de toda casa. É mercadoria de reposição, que o cliente leva de novo.</dd></div>
    <div><dt>Seis linhas em um fornecedor só</dt><dd>Da água sanitária ao saco de lixo, passando por roupas, cozinha, limpeza pesada e cuidado pessoal. Menos fornecedores e menos pedidos para administrar.</dd></div>
    <div><dt>Marca que o cliente já conhece</dt><dd>A DULAR está nas casas e no comércio mineiro desde 1988, em mais de ${numero(PONTOS)} pontos de venda.</dd></div>
    <div><dt>Fábrica, centro de distribuição e frota próprios</dt><dd>Tudo fica em Ribeirão das Neves, na Grande BH. A entrega segue a rota da sua região, em Minas Gerais e no Espírito Santo.</dd></div>
    <div><dt>Um representante por perto</dt><dd>Ele acompanha o primeiro pedido e as reposições, com os materiais de cada campanha.</dd></div>
    <div><dt>Documentação em dia</dt><dd>As Fichas com Dados de Segurança, as fichas técnicas e a situação de cada produto na Anvisa ficam reunidas na <a href="/biblioteca-tecnica/">biblioteca técnica</a>, à mão para compradores, fiscais e licitações.</dd></div>
    <div><dt>Ponto de venda no mapa</dt><dd>A página <a href="/onde-encontrar/">Onde encontrar</a> mostra ao consumidor os pontos de venda DULAR mais perto de casa.</dd></div>
  </dl>
</div></section>
<section class="lp-mix"><div class="wrap">
  <h2>O mix que vai para a sua prateleira.</h2>
  <div class="lp-linhas">${linhas.map((l) => `<div><h3>${e(l.nome)}</h3><ul>${l.itens.map((p) => `<li><a href="/produtos/${e(p.slug)}/">${e(p.nome)}</a><span>${(p.emb || []).map(e).join(", ")}</span></li>`).join("")}</ul></div>`).join("")}</div>
  <p class="lp-nota">Cada produto tem página própria, com fotos das embalagens, modo de uso e documentos. <a href="/produtos/">Abrir o catálogo completo</a></p>
</div></section>
${soPrevia(`<section class="video-produto" data-so-previa hidden><div class="wrap"><h2>Quem já revende DULAR.</h2>${vaga("Depoimentos de distribuidores.", "Espaço reservado para 2 ou 3 depoimentos reais de distribuidores e lojistas, com nome, cidade e foto, autorizados por eles. A DULAR indica quem gravar. Este bloco só aparece na prévia e some do site enquanto não houver depoimento.")}</div></section>`)}
<section class="lp-como"><div class="wrap">
  <h2>Como começar.</h2>
  <ol class="passos">
    <li><b>Você envia o cadastro</b>Cidade, perfil do negócio e volume estimado bastam para começar.</li>
    <li><b>O representante retorna</b>Com o pedido mínimo, a tabela de preços e o prazo de entrega da sua região.</li>
    <li><b>O representante acompanha</b>Do primeiro pedido às reposições.</li>
  </ol>
  <div class="acoes lp-como-acoes"><a class="btn azul" href="#cadastro">Pedir a tabela</a></div>
  <p class="lp-perfis">Atendemos distribuidores, atacadistas, atacarejos, redes de supermercados, mercados, lojas e representantes comerciais.</p>
</div></section>
<section class="lp-faq"><div class="wrap lp-duas">
  <h2>Dúvidas de quem revende.</h2>
  <div class="faq">${FAQ_B2B.map(([q, a]) => `<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join("")}</div>
</div></section>
<section class="lp-fim"><div class="wrap">
  <h2>Peça a tabela da sua região.</h2>
  <p>O representante retorna com o pedido mínimo, a tabela e o prazo de entrega para a sua cidade.</p>
  <div class="acoes"><a class="btn sol" href="#cadastro">Pedir a tabela</a>${WHATS ? `<a class="btn claro" href="${zap("Olá! Quero revender DULAR na minha região.")}" target="_blank" rel="noopener noreferrer">Falar pelo WhatsApp</a>` : ""}</div>
</div></section>`;
};

const documento = (titulo, resumo, html) => `<section class="pg-topo"><div class="wrap">
  <h1>${e(titulo)}</h1>
  <p class="lead">${resumo}</p>
</div></section>
<section><div class="wrap"><div class="texto">${html}</div></div></section>`;

const privacidade = () => documento("Privacidade e cookies.", "Esta política explica como a DULAR trata os dados pessoais de quem usa este site, de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).", `
<h2>1. Quem é o controlador</h2>
<p>LS Produtos de Limpeza Ltda (DULAR Produtos de Limpeza), CNPJ 34.807.607/0001-08, com sede na Rodovia BR-040, km 505 ao 509, Vale das Acácias, Ribeirão das Neves, MG. Contato do encarregado pelo tratamento de dados: dpo@dular.com.br.</p>
<h2>2. Dados que coletamos e por quê</h2>
<ul>
<li><b style="font-weight:500">Contato e SAC:</b> nome, telefone, e-mail, cidade, estado e mensagem, para responder à sua solicitação. Em atendimentos sobre produto, também o produto, o lote e a validade informados.</li>
<li><b style="font-weight:500">Seja distribuidor:</b> nome, empresa, CNPJ, cidade, estado, perfil do negócio, telefone e e-mail, para o contato comercial que você pediu. Se você chegou por um anúncio ou link de campanha, guardamos também o nome da campanha que aparece no endereço da página.</li>
<li><b style="font-weight:500">Trabalhe Conosco:</b> nome, e-mail, telefone, cidade, estado, áreas de interesse e o currículo, enviado em arquivo ou por link, para processos seletivos. O cadastro fica guardado por até 12 meses.</li>
<li><b style="font-weight:500">Onde encontrar:</b> o CEP digitado serve só para localizar a sua região no mapa. Ele é consultado em um serviço público de CEP e não fica guardado pela DULAR.</li>
<li><b style="font-weight:500">Área do representante:</b> quando estiver disponível, nome, e-mail, empresa e região, para dar acesso a tabelas e materiais.</li>
</ul>
<p>Usamos esses dados com base no seu consentimento, dado ao enviar o formulário, e para atender a pedidos feitos por você. Não pedimos dados além do necessário para cada finalidade.</p>
<h2>3. Cookies e medição de visitas</h2>
<p>Cookies são pequenos arquivos guardados no navegador para manter o site funcionando, lembrar preferências e medir visitas.</p>
<ul>
<li><b style="font-weight:500">Necessários:</b> indispensáveis para o funcionamento e a segurança do site e para guardar a sua escolha sobre cookies. Ficam sempre ativos.</li>
<li><b style="font-weight:500">Análise:</b> ${MEDICAO_LIGADA && MEDICAO.ga4 ? "o Google Analytics 4, do Google, mostra quantas pessoas visitam o site, de onde vêm e quais páginas veem, para melhorar o conteúdo. Funciona sem os recursos de publicidade do Google Analytics" : "ajudam a entender como o site é usado, para melhorar o conteúdo"}. Só são ativados com o seu consentimento.</li>
<li><b style="font-weight:500">Marketing:</b> ${ANUNCIOS ? `${[MEDICAO.ads ? "o Google Ads, do Google," : "", MEDICAO.pixel ? "o pixel da Meta (Facebook e Instagram)" : ""].filter(Boolean).join(" e ")} ${MEDICAO.ads && MEDICAO.pixel ? "medem" : "mede"} os resultados dos anúncios da DULAR, como cadastros enviados e cliques no WhatsApp, e ${MEDICAO.ads && MEDICAO.pixel ? "permitem" : "permite"} mostrar anúncios a quem já visitou o site. Só ${MEDICAO.ads && MEDICAO.pixel ? "funcionam" : "funciona"} com o seu consentimento. Nenhum dado digitado nos formulários é enviado a essas empresas, que tratam as informações de navegação também conforme as próprias políticas, inclusive fora do Brasil.` : "se forem ativadas ferramentas de anúncios, como as da Meta e do Google, elas só funcionarão com o seu consentimento, e esta página será atualizada com o nome de cada ferramenta."}</li>
</ul>
<p>Você pode mudar a sua escolha a qualquer momento, apagando os dados deste site nas configurações do navegador. O aviso de cookies volta a aparecer na visita seguinte.</p>
<h2>4. WhatsApp e redes sociais</h2>
<p>Ao clicar em links para o WhatsApp ou para as redes sociais, você é levado a serviços de terceiros, que tratam os dados conforme as políticas deles.</p>
<h2>5. Compartilhamento</h2>
<p>A DULAR não vende dados pessoais. Os dados são compartilhados apenas com os fornecedores que ajudam a operar o site, como hospedagem e banco de dados, sob contrato e com medidas de segurança.</p>
<p>Na página Onde encontrar, o CEP digitado é consultado na AwesomeAPI e, se ela não responder, no ViaCEP.${MAPA_RUAS ? " O mapa de ruas dessa página usa dados do OpenStreetMap, servidos pelo OpenFreeMap: para desenhar o mapa, o navegador pede as imagens a esse serviço, que recebe o endereço IP do visitante. O mapa não usa cookies." : ""} Ao tocar em uma loja da lista, o endereço é aberto no Google Maps, em outra aba.${FRAUNCES ? "" : " Para exibir a fonte dos títulos, o navegador baixa o arquivo do Google Fonts, que recebe o endereço IP do visitante."}</p>
<h2>6. Segurança e prazo de guarda</h2>
<p>Adotamos controle de acesso, criptografia na transmissão e registro de acessos. Os dados são guardados pelo tempo necessário para cumprir a finalidade ou obrigações legais e depois são excluídos.</p>
<h2>7. Seus direitos</h2>
<p>Você pode pedir a confirmação do tratamento, o acesso, a correção, a anonimização, a portabilidade e a exclusão dos seus dados, além de revogar o consentimento. Envie o pedido para dpo@dular.com.br ou pelo <a href="/contato/">formulário de contato</a>. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).</p>
<h2>8. Atualizações</h2>
<p>Esta política pode ser atualizada. A versão em vigor é sempre a publicada nesta página.</p>`);

const termos = () => documento("Termos de uso.", "Ao usar este site, você concorda com os termos abaixo.", `
<h2>1. Sobre o site</h2>
<p>Este site pertence à LS Produtos de Limpeza Ltda (DULAR Produtos de Limpeza), CNPJ 34.807.607/0001-08, e apresenta a empresa, os produtos e os canais de atendimento.</p>
<h2>2. Informações sobre os produtos</h2>
<p>As informações deste site são um resumo. O rótulo e a Ficha com Dados de Segurança de cada produto são os documentos oficiais de uso e de segurança e prevalecem em caso de diferença. Leia sempre o rótulo antes de usar.</p>
<p>Embalagens, versões e disponibilidade podem mudar sem aviso e variar conforme a região.</p>
<h2>3. Condições comerciais</h2>
<p>Este site não faz vendas. Preços, pedido mínimo e prazos são informados pelo representante da região ou pela equipe comercial da DULAR e valem apenas quando confirmados por eles.</p>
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



// Cabeçalhos de segurança e cache (Cloudflare Pages e Netlify leem o arquivo _headers na raiz do site).
let POLITICAS = null;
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
  const mapaFora = MAPA_RUAS ? ` ${new URL(MAPA_RUAS).origin}` : "";
  // Hosts das ferramentas de medição, só quando ligadas (lista do guia de CSP do Google e do pixel da Meta).
  const google = MEDICAO_LIGADA && (MEDICAO.ga4 || MEDICAO.ads), meta = MEDICAO_LIGADA && MEDICAO.pixel, ads = MEDICAO_LIGADA && MEDICAO.ads;
  const fora = (...l) => l.filter(Boolean).join(" ").replace(/^(.)/, " $1");
  const med = {
    script: fora(google && "https://www.googletagmanager.com", ads && "https://www.googleadservices.com https://www.google.com", meta && "https://connect.facebook.net"),
    img: fora(google && "https://www.googletagmanager.com https://*.google-analytics.com https://*.g.doubleclick.net https://www.google.com https://www.google.com.br",
      ads && "https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com", meta && "https://www.facebook.com"),
    connect: fora(google && "https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.g.doubleclick.net https://www.google.com https://www.google.com.br https://pagead2.googlesyndication.com",
      ads && "https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net", meta && "https://www.facebook.com https://connect.facebook.net"),
    frame: google ? "https://www.googletagmanager.com" : "'none'",
  };
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(" ")}${med.script}`,
    "style-src 'self' 'unsafe-inline'",
    "style-src-elem 'self'",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' data:${med.img}`,
    "media-src 'self'",
    `connect-src 'self' ${new URL(SUPABASE_URL).origin} https://cep.awesomeapi.com.br https://viacep.com.br https://api.pwnedpasswords.com${mapaFora}${med.connect}`,
    "worker-src 'self'",
    "form-action 'self'", "base-uri 'none'", "object-src 'none'", `frame-src ${med.frame}`, "frame-ancestors 'none'", "manifest-src 'self'", "upgrade-insecure-requests",
  ].join("; ");
  const cspPortal = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
    `connect-src ${new URL(SUPABASE_URL).origin} https://api.pwnedpasswords.com`, "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'", "manifest-src 'self'"].join("; ");
  POLITICAS = { csp, cspPortal };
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
${cache("/assets/fontes/*", "public, max-age=31536000, immutable")}${["/assets/img/*", "/assets/redes/*", "/assets/vendor/*", "/assets/mapa/*", "/assets/video/*", "/assets/logo.svg", "/assets/logo-branca.svg", "/assets/og.jpg", "/assets/og/*", "/favicon.ico", "/favicon.svg", "/apple-touch-icon.png", "/icone-192.png", "/icone-512.png"].map((c) => cache(c, "public, max-age=604800, stale-while-revalidate=86400")).join("")}${cache("/assets/docs/*", "public, max-age=86400")}${["/assets/site.css", "/assets/site.js", "/assets/imersao.js", "/assets/medicao.js", "/assets/produtos.js", "/assets/mapa.js", "/assets/lojas.json", "/assets/portal.css", "/assets/portal.js", "/assets/portal-telas.js", "/assets/portal-gestao.js"].map((c) => cache(c, "public, max-age=600, stale-while-revalidate=86400")).join("")}`;
}

// HOSPEDAGEM=ftp: o site vai por FTP para a hospedagem atual do domínio (Softmig). Lá não existe _headers:
// o Apache e o LiteSpeed leem o .htaccess e o IIS (Windows) lê o web.config. Cada servidor ignora o arquivo do outro.
// Os endereços do site antigo em WordPress (/index.php/...) passam a apontar para as páginas novas.
const ANTIGOS = [["pagina-inicial/?", "/"], ["historia/?", "/nossa-historia/"], ["produtos/?", "/produtos/"], ["linhas(/.*)?", "/produtos/"],
  ["downloads/?", "/biblioteca-tecnica/"], ["contato/?", "/contato/"], ["trabalhe-conosco/?", "/trabalhe-conosco/"]];
async function arquivosFtp() {
  const { csp, cspPortal } = POLITICAS;
  const host = new URL(SITE_URL).host;
  const seg = [["X-Content-Type-Options", "nosniff"], ["X-Frame-Options", "DENY"], ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["Permissions-Policy", "accelerometer=(), bluetooth=(), browsing-topics=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=(), xr-spatial-tracking=()"],
    ["Cross-Origin-Opener-Policy", "same-origin"]];
  const cacheAp = [["woff2?|ttf|otf", "public, max-age=31536000, immutable"], ["webp|avif|jpe?g|png|gif|svg|ico|mp4|webm", "public, max-age=604800, stale-while-revalidate=86400"],
    ["pdf", "public, max-age=86400"], ["css|m?js|json|webmanifest", "public, max-age=600, stale-while-revalidate=86400"], ["html|xml|txt", "no-cache"]];
  await escrever(".htaccess", `# Gerado pelo build.mjs para a hospedagem por FTP (Apache ou LiteSpeed).
# Se o site der "erro 500" ou "redirecionamentos demais" logo depois do envio, apague este arquivo do servidor e avise a Meridian.
DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP:X-Forwarded-Proto} !=https
  RewriteRule ^ https://${host}%{REQUEST_URI} [R=301,L]
  RewriteCond %{HTTP_HOST} !=${host} [NC]
  RewriteCond %{HTTP_HOST} =www.${host} [NC]
  RewriteRule ^ https://${host}%{REQUEST_URI} [R=301,L]
  # O site nao tem nenhum programa: qualquer arquivo de programa que aparecer no servidor e recusado (403).
  # So vale para arquivos que existem, para os enderecos antigos /index.php/... continuarem redirecionando.
  RewriteCond %{REQUEST_FILENAME} -f
  RewriteRule \\.(php[0-9]?|phtml|phar|pl|py|cgi|sh|asp|aspx|jsp)(/|$) - [F,NC]
  # Arquivos de configuracao e restos escondidos tambem nao sao entregues (menos o /.well-known, usado pelo certificado).
  RewriteRule (^|/)\\.(?!well-known/) - [F]
  RewriteRule (^|/)(web\\.config|php\\.ini|\\.user\\.ini)$ - [F,NC]
</IfModule>

# Endereços do site antigo (WordPress) levam às páginas novas.
<IfModule mod_alias.c>
${ANTIGOS.map(([de, para]) => `  RedirectMatch 301 ^/index\\.php/${de}$ ${para}`).join("\n")}
  RedirectMatch 301 ^/index\\.php(/.*)?$ /
</IfModule>

<IfModule mod_mime.c>
  AddType font/woff2 .woff2
  AddType image/webp .webp
  AddType image/svg+xml .svg
  AddType application/manifest+json .webmanifest
  AddType text/javascript .mjs
  AddType font/ttf .ttf
  AddType application/octet-stream .pfb
  AddCharset utf-8 .html .css .js .mjs .json .xml .txt .webmanifest .svg
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json application/manifest+json image/svg+xml application/xml text/xml text/plain
</IfModule>

<IfModule mod_headers.c>
  Header always set Content-Security-Policy "${csp}"
  Header always set Strict-Transport-Security "max-age=31536000"
${seg.map(([n, v]) => `  Header always set ${n} "${v}"`).join("\n")}
${cacheAp.map(([ext, v]) => `  <FilesMatch "\\.(${ext})$">\n    Header set Cache-Control "${v}"\n  </FilesMatch>`).join("\n")}
</IfModule>

<IfModule mod_authz_core.c>
  <FilesMatch "^web\\.config$">
    Require all denied
  </FilesMatch>
</IfModule>
`);
  // Portal: a política própria vale junto com a geral; nada fica em cache e nada é indexado.
  await escrever("representante/.htaccess", `# Gerado pelo build.mjs. Portal do representante.
<IfModule mod_headers.c>
  Header always add Content-Security-Policy "${cspPortal}"
  Header always set X-Robots-Tag "noindex, nofollow"
  Header always set Referrer-Policy "no-referrer"
  <FilesMatch ".">
    Header set Cache-Control "no-store"
  </FilesMatch>
</IfModule>
`);
  const x = (v) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const mime = [[".woff2", "font/woff2"], [".webp", "image/webp"], [".svg", "image/svg+xml"], [".webmanifest", "application/manifest+json"], [".json", "application/json"], [".mjs", "text/javascript"], [".ttf", "font/ttf"], [".pfb", "application/octet-stream"]];
  const cabec = (lista) => lista.map(([n, v]) => `        <remove name="${n}" />\n        <add name="${n}" value="${x(v)}" />`).join("\n");
  await escrever("web.config", `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gerado pelo build.mjs para hospedagem Windows (IIS). Apache e LiteSpeed ignoram este arquivo. -->
<configuration>
  <system.webServer>
    <defaultDocument enabled="true">
      <files>
        <clear />
        <add value="index.html" />
      </files>
    </defaultDocument>
    <staticContent>
${mime.map(([e, t]) => `      <remove fileExtension="${e}" />\n      <mimeMap fileExtension="${e}" mimeType="${t}" />`).join("\n")}
    </staticContent>
    <httpProtocol>
      <customHeaders>
${cabec([["Content-Security-Policy", csp], ["Strict-Transport-Security", "max-age=31536000"], ...seg])}
      </customHeaders>
    </httpProtocol>
  </system.webServer>
  <location path="representante">
    <system.webServer>
      <httpProtocol>
        <customHeaders>
${cabec([["Content-Security-Policy", `${csp}, ${cspPortal}`], ["Referrer-Policy", "no-referrer"], ["Cache-Control", "no-store"], ["X-Robots-Tag", "noindex, nofollow"]]).replace(/^/gm, "  ")}
        </customHeaders>
      </httpProtocol>
    </system.webServer>
  </location>
</configuration>
`);
}

const produtos = await carregarProdutos();
BUSCA = produtos.map((p) => [p.slug, p.nome, p.cat, FOTOS[p.slug] ? 1 : 0]);
CATALOGO = produtos.map((p) => ({ slug: p.slug, nome: p.nome, embalagens: p.emb || [] }));
const semRede = REDES.filter((r) => !r.url).map((r) => r.nome);
if (semRede.length) console.log(`Redes sem endereço confirmado (ícone sem link): ${semRede.join(", ")}`);
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("assets", path.join(OUT, "assets"), { recursive: true });
// Ícones e manifesto ficam na raiz do site (pasta raiz/, gerada por ferramentas/icones.py).
await cp("raiz", OUT, { recursive: true });
if (!PREVIA) await rm(path.join(OUT, "assets", "portal-demo.js"), { force: true });

const organizacao = {
  "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE_URL}/#organizacao`, name: "DULAR Produtos de Limpeza", alternateName: "DULAR", legalName: "LS Produtos de Limpeza Ltda",
  description: "Indústria mineira de produtos de limpeza, com fábrica em Ribeirão das Neves (MG).",
  url: `${SITE_URL}/`, logo: `${SITE_URL}/assets/logo.svg`, image: `${SITE_URL}/assets/og.jpg`,
  areaServed: [{ "@type": "State", name: "Minas Gerais" }, { "@type": "State", name: "Espírito Santo" }], email: "sac@dularlimpeza.com.br", telephone: "+55-31-3627-8199", taxID: "34.807.607/0001-08",
  contactPoint: [{ "@type": "ContactPoint", contactType: "customer service", telephone: "+55-31-3627-8199", email: "sac@dularlimpeza.com.br", areaServed: "BR", availableLanguage: "pt-BR" }, { "@type": "ContactPoint", contactType: "sales", telephone: "+55-31-3627-8199", email: "vendas@dularlimpeza.com.br", areaServed: ["Minas Gerais", "Espírito Santo"], availableLanguage: "pt-BR" }],
  ...(REDES.some((r) => r.url) ? { sameAs: REDES.filter((r) => r.url).map((r) => r.url) } : {}),
  address: { "@type": "PostalAddress", streetAddress: "Rodovia BR-040, km 505 ao 509, Vale das Acácias", postalCode: "33830-123", addressLocality: "Ribeirão das Neves", addressRegion: "MG", addressCountry: "BR" },
};
const siteWeb = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: "DULAR Produtos de Limpeza", alternateName: ["DULAR", "Dular Limpeza"], url: `${SITE_URL}/`, inLanguage: "pt-BR", publisher: { "@id": `${SITE_URL}/#organizacao` } };
const paginas = [
  ["/", { titulo: "Produtos de Limpeza DULAR | Fábrica em Minas desde 1988", descricao: "Água sanitária, desinfetante, amaciante, lava roupas e mais: produtos de limpeza DULAR, fabricados em Ribeirão das Neves (MG) desde 1988.", corpo: inicioC(produtos), nav: "inicio", schema: [organizacao, siteWeb] }],
  ["/produtos/", { titulo: "Produtos de Limpeza DULAR | Catálogo por linha e ambiente", descricao: "Catálogo DULAR: água sanitária, desinfetante, amaciante, lava roupas, detergente, limpa alumínio e mais, com embalagens e documentos técnicos.", corpo: listaProdutos(produtos), nav: "produtos", scripts: ["produtos"], trilha: [["Produtos", "/produtos/"]],
    schema: { "@context": "https://schema.org", "@type": "ItemList", name: "Produtos de limpeza DULAR", numberOfItems: produtos.length, itemListElement: produtos.map((p, k) => ({ "@type": "ListItem", position: k + 1, name: `${p.nome} DULAR`, url: `${SITE_URL}/produtos/${p.slug}/` })) } }],
  ["/biblioteca-tecnica/", { titulo: "FDS (antiga FISPQ) e Fichas Técnicas em PDF | DULAR", descricao: "Baixe a Ficha com Dados de Segurança (FDS, antiga FISPQ) e a ficha técnica dos produtos de limpeza DULAR, com o registro ou a notificação na Anvisa.", corpo: biblioteca(produtos), nav: "biblioteca", scripts: ["visualizador"], trilha: [["Biblioteca técnica", "/biblioteca-tecnica/"]] }],
  ["/nossa-historia/", { titulo: "Nossa História | Fábrica de produtos de limpeza DULAR", descricao: "Desde 1988 a DULAR fabrica produtos de limpeza em Ribeirão das Neves, na Grande Belo Horizonte. Conheça a história, o símbolo e os valores da marca.", corpo: sobre(), nav: "sobre", trilha: [["Nossa História", "/nossa-historia/"]] }],
  ["/trabalhe-conosco/", { titulo: "Trabalhe na DULAR | Vagas em Ribeirão das Neves (MG)", descricao: "Envie o seu currículo para as vagas da DULAR em Ribeirão das Neves (MG): produção, qualidade, logística, comercial e administrativo.", corpo: trabalhe(), nav: "trabalhe", trilha: [["Trabalhe Conosco", "/trabalhe-conosco/"]] }],
  ["/onde-encontrar/", { titulo: "Onde Comprar DULAR | Pontos de Venda em MG e ES", descricao: `Veja no mapa onde comprar produtos de limpeza DULAR: mais de ${numero(PONTOS)} pontos de venda em ${LOJAS.cidades} cidades de Minas Gerais e do Espírito Santo. Busque por cidade ou CEP.`, corpo: ondeEncontrar(), nav: "onde", scripts: ["mapa"], trilha: [["Onde encontrar", "/onde-encontrar/"]] }],
  ["/dular-responde/", { titulo: "Dúvidas sobre Produtos de Limpeza | Dular Responde", descricao: "Pode misturar água sanitária com outro produto? Como diluir? Respostas sobre o uso seguro dos produtos DULAR, conferidas com os rótulos.", corpo: responde(), trilha: [["Dular Responde", "/dular-responde/"]], schema: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: RESPONDE.map(([q, r]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: r.replace(/<[^>]+>/g, "") } })) } }],
  ["/contato/", { titulo: "Contato e SAC | DULAR Produtos de Limpeza", descricao: `Fale com a DULAR Produtos de Limpeza: SAC, comercial, varejo e distribuidores. Telefones ${FONES.map(([n]) => n).join(" e ")}, WhatsApp e formulário de contato.`, corpo: contato(produtos), nav: "contato", trilha: [["Contato e SAC", "/contato/"]] }],
  ["/seja-distribuidor/", { titulo: "Seja Distribuidor DULAR | Produtos de limpeza para revenda", descricao: "Revenda produtos de limpeza DULAR, fabricados em Ribeirão das Neves (MG) desde 1988. Peça a tabela, o pedido mínimo e o prazo de entrega para a sua cidade.", corpo: parceiro(produtos), lp: { antes: lpTopo(), depois: lpRodape() }, nav: "parceiro", scripts: ["revenda"], trilha: [["Seja distribuidor", "/seja-distribuidor/"]] }],
  ["/representante/", { titulo: "Portal do Representante | DULAR", descricao: "Acesso individual dos representantes comerciais da DULAR a tabelas de preço, pedidos, materiais de venda e documentos de licitação.", corpo: representante(), nav: "representante", robots: "noindex,follow", portal: true, scripts: ["portal", "portal-telas"] }],
  ["/privacidade/", { titulo: "Privacidade e cookies | DULAR Produtos de Limpeza", descricao: "Como a DULAR trata os dados enviados pelos formulários de contato, de currículo e de distribuidores e como o site usa cookies, de acordo com a LGPD.", corpo: privacidade(), trilha: [["Privacidade e cookies", "/privacidade/"]] }],
  ["/termos/", { titulo: "Termos de uso | DULAR Produtos de Limpeza", descricao: "Termos de uso do site da DULAR Produtos de Limpeza: informações sobre os produtos, condições comerciais, marca e conteúdo, formulários e links externos.", corpo: termos(), trilha: [["Termos de uso", "/termos/"]] }],
];
// Fotos de um produto (a principal e as das versões), sem repetir.
// Em alguns produtos a foto principal é uma cópia da foto de um dos tamanhos: arquivos iguais contam uma vez só.
const marcaDaFoto = (f) => createHash("sha1").update(readFileSync(`assets/img/${f}.webp`)).digest("hex");
const fotosDoProduto = (p) => { const vistas = new Set(); return [fotoDe(p), ...(VARIANTES[p.slug] || []).map((v) => v.f)].filter((f) => f && FOTOS[f] && !vistas.has(marcaDaFoto(f)) && vistas.add(marcaDaFoto(f))); };
const temFds = (p) => (DOCS[p.slug] || []).some((d) => d.tipo === "FDS");
// Título da página de produto: nome, marca e embalagens primeiro; o complemento entra na versão que couber em 60 caracteres.
// "FISPQ" segue no título porque é como a maioria ainda procura a ficha de segurança (o nome atual é FDS).
const tituloProduto = (p) => {
  const base = `${p.nome} DULAR${p.emb.length ? ` ${lista(p.emb)}` : ""}`;
  const finais = temFds(p) ? ["Modo de uso e FISPQ/FDS", "Uso e FISPQ/FDS", "FISPQ/FDS"] : p.uso ? ["Modo de uso e embalagens", "Modo de uso"] : ["Produtos de Limpeza"];
  const fim = finais.find((f) => `${base} | ${f}`.length <= 60);
  return fim ? `${base} | ${fim}` : base;
};
// Descrição da página de produto: frases completas, sem cortar no meio (até 158 caracteres), na melhor combinação que couber.
const descricaoProduto = (p) => {
  const base = `${p.nome} DULAR${p.emb.length ? ` em ${lista(p.emb)}` : ""}.`;
  const frase = (t) => ((t || "").match(/^[^.]*\./) || [""])[0].trim();
  const ind = frase(p.ind), desc = frase(p.desc);
  const veja = [p.uso ? "modo de uso" : "", p.prec ? "cuidados" : "", temFds(p) ? "FISPQ/FDS em PDF" : ""].filter(Boolean);
  const longo = veja.length ? `Veja ${lista(veja)}.` : "", curto = temFds(p) ? "Veja o modo de uso e a FISPQ/FDS." : "";
  const versoes = p.versoes.length && !p.versoes.every((v) => ind.includes(v)) ? `Nas versões ${lista(p.versoes)}.` : "";
  const opcoes = [[base, ind, longo], [base, desc, longo], [base, ind, curto], [base, desc, curto], [base, ind, versoes], [base, ind, desc], [base, ind], [base, desc], [base, longo], [base]];
  const prontas = opcoes.filter((o) => o.slice(1).every(Boolean) || o.length === 1).map((o) => o.join(" ").replace(/\s+/g, " ").trim());
  return prontas.find((x) => x.length <= 158) || base;
};
const produtoLd = (p) => {
  const fotos = fotosDoProduto(p);
  const descricao = [p.desc, p.ind].filter(Boolean).join(" ");
  const props = [
    p.anvisa && p.reg ? { "@type": "PropertyValue", name: `${p.reg} na Anvisa`, value: p.anvisa } : null,
    p.emb.length ? { "@type": "PropertyValue", name: "Embalagens", value: lista(p.emb) } : null,
    p.versoes.length ? { "@type": "PropertyValue", name: "Versões", value: lista(p.versoes) } : null,
  ].filter(Boolean);
  return {
    "@context": "https://schema.org", "@type": "Product", "@id": `${SITE_URL}/produtos/${p.slug}/#produto`, name: `${p.nome} DULAR`, category: p.tipo,
    brand: { "@type": "Brand", name: "DULAR" },
    manufacturer: { "@type": "Organization", "@id": `${SITE_URL}/#organizacao`, name: "DULAR Produtos de Limpeza", url: `${SITE_URL}/` },
    ...(descricao ? { description: descricao } : {}),
    url: `${SITE_URL}/produtos/${p.slug}/`, mainEntityOfPage: `${SITE_URL}/produtos/${p.slug}/`,
    ...(fotos.length ? { image: fotos.map((f) => `${SITE_URL}/assets/img/${f}.webp`) } : {}),
    ...(props.length ? { additionalProperty: props } : {}),
  };
};
for (const p of produtos) {
  paginas.push([`/produtos/${p.slug}/`, {
    titulo: tituloProduto(p),
    descricao: descricaoProduto(p),
    corpo: produto(p, produtos), nav: "produtos", scripts: ["produtos", "visualizador"], trilha: [["Produtos", "/produtos/"], [p.nome, `/produtos/${p.slug}/`]],
    imagem: existsSync(`assets/og/${p.slug}.jpg`) ? { src: `/assets/og/${p.slug}.jpg`, alt: `${p.nome} DULAR` } : null,
    schema: produtoLd(p),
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
// Mapa do site: páginas indexáveis, com a data da última mudança de conteúdo e, nas páginas de produto, as fotos.
const fotosDaPagina = (c) => { const m = c.match(/^\/produtos\/([^/]+)\/$/), p = m && produtos.find((x) => x.slug === m[1]); return p ? fotosDoProduto(p) : []; };
await escrever("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${paginas.filter(([, d]) => !(d.robots || "").includes("noindex")).map(([c]) => `  <url><loc>${e(SITE_URL + c)}</loc><lastmod>${datas[c][1]}</lastmod>${fotosDaPagina(c).map((f) => `<image:image><image:loc>${e(`${SITE_URL}/assets/img/${f}.webp`)}</image:loc></image:image>`).join("")}</url>`).join("\n")}\n</urlset>\n`);
await escrever("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
if (!PREVIA) {
  const cab = await cabecalhos();
  if (process.env.HOSPEDAGEM === "ftp") await arquivosFtp(); else await escrever("_headers", cab);
}
// Versão nos endereços de CSS e JS (?v=...): depois de uma atualização, o navegador busca os arquivos novos
// em vez de juntar a página nova com o estilo antigo guardado no cache.
if (!PREVIA) {
  const versoes = new Map();
  const versao = (rel) => { if (!versoes.has(rel)) { const arq = path.join(OUT, rel); versoes.set(rel, existsSync(arq) ? createHash("sha1").update(readFileSync(arq)).digest("hex").slice(0, 10) : ""); } return versoes.get(rel); };
  const htmls = [];
  const varrer = async (d) => { for (const it of await readdir(d, { withFileTypes: true })) { const c = path.join(d, it.name); if (it.isDirectory()) await varrer(c); else if (it.name.endsWith(".html")) htmls.push(c); } };
  await varrer(OUT);
  for (const arq of htmls) {
    const antes = await readFile(arq, "utf8");
    const depois = antes.replace(/(href|src)="\/(assets\/[a-z0-9-]+\.(?:css|js))"/g, (m, attr, rel) => { const v = versao(rel); return v ? `${attr}="/${rel}?v=${v}"` : m; });
    if (depois !== antes) await writeFile(arq, depois);
  }
}
// Cidades de MG e ES para a consulta da página Seja distribuidor: [nome, uf, lon, lat, código IBGE, pontos de venda].
await escrever("assets/revenda-cidades.json", JSON.stringify({ atualizado: LOJAS.atualizado, c: MAPA_REV.cidades }));
console.log(`Site gerado em ${OUT}/ com ${paginas.length + 1} páginas.`);
