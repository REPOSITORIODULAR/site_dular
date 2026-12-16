// Onde encontrar: localizador de pontos de venda, com o mapa dentro da página.
// O mapa usa a biblioteca MapLibre GL JS (assets/vendor/maplibre). No site publicado ele mostra ruas, com dados do
// OpenStreetMap; onde esse serviço não puder ser usado (a prévia de aprovação, ou uma falha de rede), entra o mapa
// de base que vai junto com o site (assets/mapa/base.json). A lista de cidades funciona mesmo sem o mapa.
// Dados (assets/lojas.json, feito por ferramentas/lojas.py): cada cidade traz as suas lojas como [nome, quantas, extra].
// "extra" é opcional e só existe quando a DULAR informa o endereço: [endereço, bairro, CEP, telefone, longitude, latitude].
// Loja com posição ganha um pino próprio no mapa e o endereço aparece no balão, sem sair do site.
(function () {
  "use strict";
  var raiz = document.querySelector("[data-loc]");
  if (!raiz) return;
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());
  var meu = document.currentScript || document.querySelector('script[src*="mapa.js"]');
  var base = new URL(((meu && meu.getAttribute("src")) || "/assets/mapa.js").replace(/mapa\.js.*$/, ""), document.baseURI).href;
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s) { return raiz.querySelector(s); };
  var tela = $("#loc-mapa"), campo = $("#loc-campo"), form = $("[data-loc-busca]"), resumo = $("#loc-resumo"), lista = $("#loc-lista"),
    detalhe = $("#loc-detalhe"), aviso = $(".loc-aviso"), resultados = $(".loc-resultados"), caixaMapa = $(".loc-mapa");
  if (!tela || !lista || !detalhe) return;
  var AMARELO = "#FFCC29", NOITE = "#072C78", VERMELHO = "#E73337", AGUA = "#041C52", TERRA = "#0B3186";
  var CASA = [[-51.4, -23.2], [-39.1, -13.9]];     // Minas Gerais e Espírito Santo
  var SEDE = 3154606;                              // Ribeirão das Neves, onde fica a fábrica
  var resumoPadrao = resumo ? resumo.textContent : "";

  function el(tag, cls, txt) { var x = document.createElement(tag); if (cls) x.className = cls; if (txt !== undefined && txt !== null) x.textContent = txt; return x; }
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); }
  function conta(n, um, varios) { return n === 1 ? "1 " + um : n.toLocaleString("pt-BR") + " " + varios; }
  function km(a, b) {
    var r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function ler(url, ms) {
    var c = window.AbortController ? new AbortController() : null, t = c ? setTimeout(function () { c.abort(); }, ms || 12000) : 0;
    return fetch(url, c ? { signal: c.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function icone(d) {
    var ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); p.setAttribute("d", d); s.appendChild(p); return s;
  }
  var I_FORA = "M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5";

  // ---------- Dados ----------
  var cidades = [], porId = {}, sedes = null, pedindoSedes = null, sel = null;
  function montar(d) {
    cidades = (d.c || []).map(function (c, i) { return { i: i, nome: c[0], uf: c[1], lat: c[2], lon: c[3], n: c[4], lojas: c[5] || [], id: c[6], chave: norm(c[0]) }; });
    cidades.forEach(function (c) { porId[c.id] = c; });
  }
  function carregarSedes() {
    if (sedes) return Promise.resolve(sedes);
    if (!pedindoSedes) pedindoSedes = ler(base + "mapa/sedes.json").then(function (d) { sedes = d; return d; }).catch(function () { pedindoSedes = null; return []; });
    return pedindoSedes;
  }
  function maisPerto(ponto, quantos) {
    return cidades.map(function (c) { return [c, km(ponto, [c.lon, c.lat])]; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, quantos || 4);
  }

  // ---------- Painel: lista, busca e cidade escolhida ----------
  function vista(qual) { resultados.setAttribute("data-vista", qual); lista.hidden = qual !== "lista"; detalhe.hidden = qual === "lista"; }
  function marcarLista(c) {
    [].forEach.call(lista.querySelectorAll("button[aria-current]"), function (b) { b.removeAttribute("aria-current"); });
    if (!c) return;
    var b = lista.querySelector('button[data-id="' + c.id + '"]'); if (b) b.setAttribute("aria-current", "true");
  }
  function filtrar(texto) {
    var t = norm(texto), n = 0;
    [].forEach.call(lista.children, function (li) {
      var some = !!t && li.getAttribute("data-chave").indexOf(t) === -1; li.hidden = some; if (!some) n++;
    });
    lista.classList.toggle("filtrada", !!t);   // com busca, a lista mostra todos os achados (no celular ela abre só com as primeiras cidades)
    if (!resumo) return;
    if (!t) resumo.textContent = resumoPadrao;
    else if (n) resumo.textContent = conta(n, "cidade com DULAR", "cidades com DULAR") + " para “" + texto.trim() + "”.";
    else resumo.textContent = "Nenhuma cidade com ponto de venda tem esse nome. Aperte Buscar para ver as mais próximas.";
  }
  function voltar(foco) {
    sel = null; vista("lista"); marcarLista(null); realcar(null); if (popup) popup.remove();
    if (foco && campo) campo.focus();
  }
  // No celular a lista abre com as cidades com mais pontos de venda; o botão mostra todas e leva o foco para a primeira que entrou.
  var mais = $("[data-loc-mais]");
  if (mais) mais.addEventListener("click", function () {
    var antes = [].filter.call(lista.children, function (li) { return li.offsetParent !== null; }).length;
    resultados.classList.add("toda");
    var b = lista.children[antes] && lista.children[antes].querySelector("button"); if (b) b.focus({ preventScroll: true });
  });
  function botaoVoltar() { var b = el("button", "loc-voltar", "Todas as cidades"); b.type = "button"; b.addEventListener("click", function () { voltar(true); }); return b; }
  function falar(cidade) {
    var acoes = el("div", "acoes");
    if (cfg.whats) {
      var w = el("a", "btn sol", "Perguntar pelo WhatsApp"); w.target = "_blank"; w.rel = "noopener noreferrer";
      w.href = "https://wa.me/" + cfg.whats + "?text=" + encodeURIComponent("Olá! Quero saber onde comprar DULAR" + (cidade ? " em " + cidade : "") + ".");
      acoes.appendChild(w);
    }
    if (cfg.fone) { var f = el("a", "btn linha", "Ligar " + cfg.fone[0]); f.href = "tel:" + cfg.fone[1]; acoes.appendChild(f); }
    return acoes;
  }
  function extra(l) { var x = l && l[2]; return x && typeof x === "object" && x[0] ? x : null; }
  function temPonto(l) { var x = extra(l); return !!x && typeof x[4] === "number" && typeof x[5] === "number" && isFinite(x[4]) && isFinite(x[5]); }
  function rua(x) { return [x[0], x[1]].filter(Boolean).join(", "); }
  function noGoogle(l, c, rota) {
    var x = extra(l), alvo = (x ? l[0] + ", " + rua(x) : l[0]) + ", " + c.nome + " - " + c.uf;
    return rota ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(alvo) : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(alvo);
  }
  function linhaLoja(l, c) {
    var li = el("li"), x = extra(l), noMapa = temPonto(l), a = el(noMapa ? "button" : "a"), txt = el("span", "loc-loja-txt");
    txt.appendChild(el("b", "", l[0])); if (x) txt.appendChild(el("small", "", rua(x)));
    a.appendChild(txt);
    if (noMapa) {
      a.type = "button"; a.setAttribute("aria-label", l[0] + ", " + rua(x) + ". Mostrar no mapa");
      a.addEventListener("click", function () { verLoja(c, l, true); });
    } else {
      a.href = noGoogle(l, c); a.target = "_blank"; a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", l[0] + (x ? ", " + rua(x) : "") + (l[1] ? ", " + l[1] + " lojas" : "") + ". Ver o endereço no Google Maps, em nova aba");
      if (l[1]) a.appendChild(el("span", "loc-loja-n", l[1] + " lojas")); a.appendChild(icone(I_FORA));
    }
    li.appendChild(a); return li;
  }
  function detalhar(c, nota) {
    detalhe.textContent = "";
    detalhe.appendChild(botaoVoltar());
    if (nota) detalhe.appendChild(el("p", "loc-nota", nota));
    var h = el("h2", "loc-cidade", c.nome + ", " + c.uf); h.tabIndex = -1; detalhe.appendChild(h);
    detalhe.appendChild(el("p", "loc-conta", conta(c.n, "ponto de venda", "pontos de venda")));
    if (c.id === SEDE) detalhe.appendChild(el("p", "loc-sede", "É aqui que fica a fábrica da DULAR: Rodovia BR-040, km 505 ao 509, Vale das Acácias."));
    var ul = el("ul", "loc-lojas"), LIMITE = 24;
    c.lojas.slice(0, LIMITE).forEach(function (l) { ul.appendChild(linhaLoja(l, c)); });
    detalhe.appendChild(ul);
    if (c.lojas.length > LIMITE) {
      var mais = el("button", "btn linha loc-mais", "Mostrar as outras " + (c.lojas.length - LIMITE)); mais.type = "button";
      mais.addEventListener("click", function () { c.lojas.slice(LIMITE).forEach(function (l) { ul.appendChild(linhaLoja(l, c)); }); mais.remove(); });
      detalhe.appendChild(mais);
    }
    var comPonto = c.lojas.some(temPonto);
    detalhe.appendChild(el("p", "mini", (comPonto ? "Toque em uma loja para ver o endereço no mapa. " : "Toque em uma loja para ver o endereço no Google Maps. ") + "Lista de clientes informada pela DULAR; confirme com a loja se o produto que você procura está disponível."));
    detalhe.appendChild(falar(c.nome + ", " + c.uf));
    vista("cidade");
  }
  function escolher(c, o) {
    o = o || {};
    sel = c; detalhar(c, o.nota); marcarLista(c); realcar(c);
    if (mapa) { irPara(c); abrirPopup(c); } else pendente = c;
    if (o.rolar !== false && window.innerWidth < 1000 && caixaMapa) caixaMapa.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "start" });
    if (o.foco) { var h = detalhe.querySelector(".loc-cidade"); if (h) h.focus({ preventScroll: true }); }
  }
  // Lugar sem ponto de venda (ou CEP): mostra as cidades com DULAR mais próximas.
  function mostrarPerto(lugar, titulo, texto) {
    detalhe.textContent = "";
    detalhe.appendChild(botaoVoltar());
    var h = el("h2", "loc-cidade", titulo); h.tabIndex = -1; detalhe.appendChild(h);
    if (texto) detalhe.appendChild(el("p", "loc-texto", texto));
    var perto = lugar.lon === null ? [] : maisPerto([lugar.lon, lugar.lat], 5);
    if (perto.length) {
      var ol = el("ol", "loc-perto");
      perto.forEach(function (p) {
        var li = el("li"), b = el("button"); b.type = "button";
        b.appendChild(el("b", "", p[0].nome + ", " + p[0].uf)); b.appendChild(el("span", "", "a cerca de " + Math.max(5, Math.round(p[1] / 5) * 5) + " km"));
        b.appendChild(el("small", "", conta(p[0].n, "ponto de venda", "pontos de venda")));
        b.addEventListener("click", function () { escolher(p[0], { foco: true }); });
        li.appendChild(b); ol.appendChild(li);
      });
      detalhe.appendChild(ol);
    }
    detalhe.appendChild(el("p", "mini", "Quer DULAR mais perto? Fale com a gente: indicamos onde comprar na sua região."));
    detalhe.appendChild(falar(lugar.nome ? lugar.nome + (lugar.uf ? ", " + lugar.uf : "") : ""));
    vista("perto"); marcarLista(null); realcar(null); if (popup) popup.remove(); sel = null;
    marcarVoce(lugar);
    if (mapa && lugar.lon !== null) {
      var pts = [[lugar.lon, lugar.lat]].concat(perto.slice(0, 3).map(function (p) { return [p[0].lon, p[0].lat]; }));
      var x0 = Math.min.apply(null, pts.map(function (p) { return p[0]; })), x1 = Math.max.apply(null, pts.map(function (p) { return p[0]; }));
      var y0 = Math.min.apply(null, pts.map(function (p) { return p[1]; })), y1 = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
      mapa.fitBounds([[x0, y0], [x1, y1]], { padding: margem(70), maxZoom: 9.5, duration: calmo ? 0 : 900 });
    }
    h.focus({ preventScroll: true });
  }

  // ---------- CEP ----------
  // Faixas de CEP dos Correios por estado (cinco primeiros dígitos).
  var FAIXAS = [[1000, 19999, "SP"], [20000, 28999, "RJ"], [29000, 29999, "ES"], [30000, 39999, "MG"], [40000, 48999, "BA"], [49000, 49999, "SE"], [50000, 56999, "PE"], [57000, 57999, "AL"], [58000, 58999, "PB"], [59000, 59999, "RN"], [60000, 63999, "CE"], [64000, 64999, "PI"], [65000, 65999, "MA"], [66000, 68899, "PA"], [68900, 68999, "AP"], [69000, 69299, "AM"], [69300, 69399, "RR"], [69400, 69899, "AM"], [69900, 69999, "AC"], [70000, 72799, "DF"], [72800, 72999, "GO"], [73000, 73699, "DF"], [73700, 76799, "GO"], [76800, 76999, "RO"], [77000, 77999, "TO"], [78000, 78899, "MT"], [79000, 79999, "MS"], [80000, 87999, "PR"], [88000, 89999, "SC"], [90000, 99999, "RS"]];
  // Em Minas, os três primeiros dígitos apontam a região: [de, até, cidade de referência, longitude, latitude].
  var MINAS = [[300, 319, "Belo Horizonte", -43.94, -19.92], [320, 323, "Contagem", -44.05, -19.93], [324, 324, "Ibirité", -44.06, -20.02], [326, 326, "Betim", -44.2, -19.97], [330, 331, "Santa Luzia", -43.85, -19.77], [332, 332, "Vespasiano", -43.92, -19.69], [334, 334, "Lagoa Santa", -43.89, -19.63], [336, 336, "Pedro Leopoldo", -44.04, -19.62], [338, 338, "Ribeirão das Neves", -44.09, -19.77], [340, 340, "Nova Lima", -43.85, -19.99], [345, 347, "Sabará", -43.81, -19.89], [350, 350, "Governador Valadares", -41.95, -18.85], [355, 355, "Divinópolis", -44.89, -20.14], [357, 357, "Sete Lagoas", -44.25, -19.47], [360, 360, "Juiz de Fora", -43.35, -21.76], [362, 362, "Barbacena", -43.77, -21.23], [370, 370, "Varginha", -45.43, -21.55], [377, 377, "Poços de Caldas", -46.56, -21.79], [380, 380, "Uberaba", -47.93, -19.75], [384, 384, "Uberlândia", -48.28, -18.92], [387, 387, "Patos de Minas", -46.52, -18.58], [394, 394, "Montes Claros", -43.86, -16.73], [398, 398, "Teófilo Otoni", -41.51, -17.86]];
  var UF_NOME = { MG: "Minas Gerais", ES: "Espírito Santo" };
  function ufDoCep(cep) { var n = parseInt(cep.slice(0, 5), 10); for (var i = 0; i < FAIXAS.length; i++) if (n >= FAIXAS[i][0] && n <= FAIXAS[i][1]) return FAIXAS[i][2]; return ""; }
  // No site publicado o CEP é consultado num serviço público para achar a cidade e a posição. Na prévia vale a tabela acima.
  function localizar(cep) {
    var uf = ufDoCep(cep), tres = parseInt(cep.slice(0, 3), 10), ref = null;
    if (uf === "MG") MINAS.forEach(function (m) { if (tres >= m[0] && tres <= m[1]) ref = m; });
    var local = { uf: uf, nome: ref ? ref[2] : "", lon: ref ? ref[3] : null, lat: ref ? ref[4] : null, aprox: true };
    if (cfg.previa || !window.fetch) return Promise.resolve(local);
    return ler("https://cep.awesomeapi.com.br/json/" + cep, 3500).then(function (j) {
      var lat = parseFloat(j.lat), lon = parseFloat(j.lng);
      if (!j.city || !isFinite(lat) || !isFinite(lon) || lat < -35 || lat > 6 || lon < -75 || lon > -33) throw new Error("sem posição");
      return { uf: /^[A-Z]{2}$/.test(j.state || "") ? j.state : uf, nome: String(j.city).slice(0, 60), lon: lon, lat: lat, aprox: false };
    }).catch(function () {
      return ler("https://viacep.com.br/ws/" + cep + "/json/", 3500).then(function (j) {
        if (!j || j.erro || !j.localidade) throw new Error("não achou");
        return carregarSedes().then(function (s) {
          var chave = norm(j.localidade), achou = s.filter(function (x) { return norm(x[0]) === chave && x[1] === j.uf; })[0];
          return { uf: /^[A-Z]{2}$/.test(j.uf || "") ? j.uf : uf, nome: String(j.localidade).slice(0, 60), lon: achou ? achou[2] : local.lon, lat: achou ? achou[3] : local.lat, aprox: !achou };
        });
      });
    }).catch(function () { return local; });
  }
  function buscarCep(cep) {
    var bonito = cep.slice(0, 5) + "-" + cep.slice(5);
    if (resumo) resumo.textContent = "Procurando o CEP " + bonito + "…";
    localizar(cep).then(function (onde) {
      if (resumo) resumo.textContent = resumoPadrao;
      if (!onde.uf) { mostrarPerto({ nome: "", uf: "", lon: null, lat: null }, "Não reconhecemos este CEP.", "Confira os números ou busque pelo nome da sua cidade."); return; }
      if (!UF_NOME[onde.uf] && onde.lon === null) { mostrarPerto({ nome: "", uf: onde.uf, lon: null, lat: null }, "A DULAR atende Minas Gerais e o Espírito Santo.", "O CEP " + bonito + " é de outro estado. Fale com o comercial para saber como comprar na sua região."); return; }
      var exata = cidades.filter(function (c) { return c.chave === norm(onde.nome) && c.uf === onde.uf; })[0];
      if (exata) { escolher(exata, { nota: "CEP " + bonito + (onde.aprox ? ", pela região do CEP" : ""), foco: true }); return; }
      if (onde.lon === null) { mostrarPerto({ nome: "", uf: onde.uf, lon: null, lat: null }, "CEP " + bonito + ", " + (UF_NOME[onde.uf] || onde.uf), "Busque pelo nome da sua cidade para ver os pontos de venda mais próximos."); return; }
      var titulo = onde.nome ? "Perto de " + onde.nome + (onde.uf ? ", " + onde.uf : "") : "Perto do CEP " + bonito;
      mostrarPerto({ nome: onde.nome, uf: onde.uf, lon: onde.lon, lat: onde.lat }, titulo, (onde.aprox ? "A posição é aproximada, pela faixa do CEP. " : "") + "As cidades com DULAR mais próximas:");
    });
  }
  function buscar(valor) {
    var texto = String(valor || "").trim(), digitos = texto.replace(/\D/g, "");
    if (!texto) { voltar(false); filtrar(""); return; }
    if (digitos.length >= 5 && !/[a-zA-ZÀ-ÿ]/.test(texto)) {
      if (digitos.length !== 8) { if (resumo) resumo.textContent = "O CEP tem 8 números. Confira e tente de novo."; return; }
      buscarCep(digitos); return;
    }
    var t = norm(texto.replace(/[-,/]\s*[a-zA-Z]{2}\s*$/, ""));
    var exatas = cidades.filter(function (c) { return c.chave === t; }), comeca = cidades.filter(function (c) { return c.chave.indexOf(t) === 0; });
    if (exatas.length === 1 || (!exatas.length && comeca.length === 1)) { escolher(exatas[0] || comeca[0], { foco: true }); return; }
    if (exatas.length > 1 || comeca.length > 1) { vista("lista"); filtrar(texto); return; }
    carregarSedes().then(function (s) {
      var achou = s.filter(function (x) { return norm(x[0]) === t; })[0] || s.filter(function (x) { return norm(x[0]).indexOf(t) === 0; })[0];
      if (!achou) { mostrarPerto({ nome: "", uf: "", lon: null, lat: null }, "Não encontramos “" + texto + "”.", "A busca cobre as cidades de Minas Gerais e do Espírito Santo. Confira o nome ou digite o CEP."); return; }
      var com = porId[achou[4]];
      if (com) { escolher(com, { foco: true }); return; }
      mostrarPerto({ nome: achou[0], uf: achou[1], lon: achou[2], lat: achou[3] }, "Perto de " + achou[0] + ", " + achou[1], "Ainda não há ponto de venda cadastrado nessa cidade. Os mais próximos ficam em:");
    });
  }

  // ---------- Mapa ----------
  var ml = null, mapa = null, modo = "", popup = null, pendente = null, voce = null, comMunicipios = false, iniciou = false, realcado = null;
  // Tempo máximo para o mapa terminar de abrir. Os testes podem encurtar com data-espera-mapa no bloco do localizador.
  var vigia = 0, ouvindoTela = false, ESPERA_MAPA = +raiz.getAttribute("data-espera-mapa") || 40000;
  function margem(m) { var w = tela.clientWidth; return w < 520 ? Math.min(m, 36) : m; }
  function estado(texto, erro) { if (!aviso) return; aviso.hidden = !texto; aviso.textContent = texto || ""; aviso.classList.toggle("erro", !!erro); }
  var FONTES = function () { return { "Poppins Regular": base + "fontes/poppins-400.woff", "Poppins Medium": base + "fontes/poppins-500.woff", "Poppins Bold": base + "fontes/poppins-700.woff" }; };
  var HALO = { "text-halo-color": NOITE, "text-halo-width": 1.3 };

  function estiloBase(b) {
    var fontes = {};
    Object.keys(b).forEach(function (k) { fontes[k] = { type: "geojson", data: b[k] }; });
    return {
      version: 8, "font-faces": FONTES(), sources: fontes,
      layers: [
        { id: "fundo", type: "background", paint: { "background-color": AGUA } },
        { id: "paises", type: "fill", source: "paises", paint: { "fill-color": ["case", ["has", "br"], "#0A2F80", "#08266A"] } },
        { id: "paises-l", type: "line", source: "paises", paint: { "line-color": "rgba(255,255,255,0.28)", "line-width": 1 } },
        { id: "estados", type: "fill", source: "estados", paint: { "fill-color": ["case", ["==", ["get", "a"], 1], "#0E41A8", "#0A2F80"] } },
        { id: "urbano", type: "fill", source: "urbano", minzoom: 6.5, paint: { "fill-color": "rgba(255,255,255,0.08)" } },
        { id: "lagos", type: "fill", source: "lagos", paint: { "fill-color": AGUA } },
        { id: "rios", type: "line", source: "rios", minzoom: 4.5, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#06235F", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.7, 10, 2.2] } },
        { id: "rodovias-3", type: "line", source: "rodovias", minzoom: 7, filter: ["==", ["get", "t"], 3], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#2A55B8", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 10, 1.4] } },
        { id: "rodovias-2", type: "line", source: "rodovias", minzoom: 5.2, filter: ["==", ["get", "t"], 2], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#3F6BD0", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 10, 1.9] } },
        { id: "rodovias-1", type: "line", source: "rodovias", filter: ["==", ["get", "t"], 1], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#6E97F0", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 10, 2.6] } },
        { id: "estados-l", type: "line", source: "estados", layout: { "line-join": "round" }, paint: { "line-color": "rgba(255,255,255,0.4)", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 9, 1.6] } },
        { id: "nome-pais", type: "symbol", source: "rotulos", maxzoom: 6.5, filter: ["==", ["get", "t"], "pais"], layout: { "text-field": ["get", "n"], "text-font": ["Poppins Medium"], "text-size": ["interpolate", ["linear"], ["zoom"], 3, 11, 6, 15], "text-max-width": 7 }, paint: Object.assign({ "text-color": "rgba(255,255,255,0.6)" }, HALO) },
        { id: "nome-estado", type: "symbol", source: "rotulos", minzoom: 4.2, maxzoom: 8.2, filter: ["==", ["get", "t"], "estado"], layout: { "text-field": ["get", "n"], "text-font": ["Poppins Medium"], "text-transform": "uppercase", "text-letter-spacing": 0.14, "text-size": ["interpolate", ["linear"], ["zoom"], 4, 9.5, 8, 14], "text-max-width": 8 }, paint: Object.assign({ "text-color": ["case", ["==", ["get", "a"], 1], "rgba(255,255,255,0.72)", "rgba(255,255,255,0.42)"] }, HALO) },
        { id: "nome-fora", type: "symbol", source: "rotulos", minzoom: 4.4, filter: ["all", ["==", ["get", "t"], "cidade"], ["<=", ["get", "p"], ["step", ["zoom"], 2, 5.5, 4, 6.8, 10]]], layout: { "text-field": ["get", "n"], "text-font": ["Poppins Regular"], "text-size": 11.5, "symbol-sort-key": ["get", "p"], "text-max-width": 7 }, paint: Object.assign({ "text-color": "rgba(255,255,255,0.62)" }, HALO) }
      ]
    };
  }
  function estiloRuas(ruas, fonte, area) {
    var camadas = ruas.camadas.slice(), agua = camadas.map(function (c) { return c.id; }).indexOf("water");
    camadas.splice(agua < 0 ? 1 : agua, 0, { id: "area", type: "fill", source: "area", paint: { "fill-color": "#1147B6", "fill-opacity": 0.5 } });
    return { version: 8, "font-faces": FONTES(), sources: { openmaptiles: fonte, area: { type: "geojson", data: area } }, layers: camadas };
  }

  function pontos() {
    return { type: "FeatureCollection", features: cidades.map(function (c) { return { type: "Feature", id: c.id, properties: { id: c.id, n: c.nome, l: c.n, f: c.id === SEDE ? 1 : 0 }, geometry: { type: "Point", coordinates: [c.lon, c.lat] } }; }) };
  }
  var ESCOLHIDO = ["boolean", ["feature-state", "sel"], false];
  function camadasDosPinos() {
    var raioGrupo = ["step", ["get", "soma"], 15, 20, 18, 100, 22, 400, 27];
    var raioPino = ["interpolate", ["linear"], ["get", "l"], 1, 6, 5, 8.5, 20, 11.5, 100, 15.5, 600, 21];
    mapa.addSource("pontos", { type: "geojson", data: pontos(), cluster: true, clusterMaxZoom: 7, clusterRadius: 44, clusterProperties: { soma: ["+", ["get", "l"]] } });
    mapa.addLayer({ id: "grupos-halo", type: "circle", source: "pontos", filter: ["has", "point_count"], paint: { "circle-radius": ["+", raioGrupo, 7], "circle-color": AMARELO, "circle-opacity": 0.22 } });
    mapa.addLayer({ id: "grupos", type: "circle", source: "pontos", filter: ["has", "point_count"], paint: { "circle-radius": raioGrupo, "circle-color": AMARELO, "circle-stroke-color": NOITE, "circle-stroke-width": 2 } });
    mapa.addLayer({ id: "grupos-n", type: "symbol", source: "pontos", filter: ["has", "point_count"], layout: { "text-field": ["to-string", ["get", "soma"]], "text-font": ["Poppins Bold"], "text-size": 12.5, "text-allow-overlap": true, "text-padding": 9 }, paint: { "text-color": NOITE } });
    mapa.addLayer({ id: "pinos", type: "circle", source: "pontos", filter: ["!", ["has", "point_count"]], paint: {
      "circle-radius": raioPino, "circle-color": ["case", ESCOLHIDO, VERMELHO, AMARELO],
      "circle-stroke-color": ["case", ESCOLHIDO, "#FFFFFF", NOITE], "circle-stroke-width": ["case", ESCOLHIDO, 3.5, 2] } });
    // Todo círculo reserva o seu espaço entre os nomes do mapa; o número só aparece a partir de 10 pontos de venda.
    mapa.addLayer({ id: "pinos-n", type: "symbol", source: "pontos", filter: ["!", ["has", "point_count"]], layout: { "text-field": ["case", [">=", ["get", "l"], 10], ["to-string", ["get", "l"]], "0"], "text-font": ["Poppins Bold"], "text-size": 11, "text-allow-overlap": true, "text-padding": 5 },
      paint: { "text-color": ["case", ESCOLHIDO, "#FFFFFF", NOITE], "text-opacity": ["case", [">=", ["get", "l"], 10], 1, 0] } });
    // No mapa de ruas os nomes das cidades já vêm dos dados a partir de certo zoom: o nome do círculo sai para não repetir.
    mapa.addLayer({ id: "pinos-nome", type: "symbol", source: "pontos", minzoom: 6.4, maxzoom: modo === "ruas" ? 9.6 : 24, filter: ["!", ["has", "point_count"]], layout: {
      "text-field": ["get", "n"], "text-font": ["Poppins Medium"], "text-size": ["interpolate", ["linear"], ["zoom"], 6.4, 11.5, 10, 14],
      "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": ["interpolate", ["linear"], ["get", "l"], 1, 0.85, 20, 1.25, 100, 1.55, 600, 2], "text-justify": "auto",
      "symbol-sort-key": ["-", 0, ["get", "l"]], "text-max-width": 8, "text-optional": true },
      paint: Object.assign({ "text-color": "#FFFFFF" }, HALO) });
  }
  // Lojas com endereço e posição informados: um pino por loja, que aparece quando o mapa chega perto da cidade.
  function pontosDasLojas() {
    var f = [];
    cidades.forEach(function (c) { c.lojas.forEach(function (l, k) { if (temPonto(l)) f.push({ type: "Feature", id: c.i * 1000 + k, properties: { c: c.id, k: k, n: l[0] }, geometry: { type: "Point", coordinates: [l[2][4], l[2][5]] } }); }); });
    return { type: "FeatureCollection", features: f };
  }
  function camadasDasLojas() {
    var fc = pontosDasLojas(); if (!fc.features.length) return;
    mapa.addSource("lojas", { type: "geojson", data: fc });
    mapa.addLayer({ id: "lojas-p", type: "circle", source: "lojas", minzoom: 9.8, paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 5, 14, 8.5], "circle-color": ["case", ESCOLHIDO, VERMELHO, "#FFFFFF"],
      "circle-stroke-color": ["case", ESCOLHIDO, "#FFFFFF", VERMELHO], "circle-stroke-width": 3 } });
    mapa.addLayer({ id: "lojas-nome", type: "symbol", source: "lojas", minzoom: 12.5, layout: {
      "text-field": ["get", "n"], "text-font": ["Poppins Medium"], "text-size": 12, "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": 1, "text-justify": "auto", "text-max-width": 9, "text-optional": true },
      paint: Object.assign({ "text-color": "#FFFFFF" }, HALO) });
    mapa.on("click", "lojas-p", function (ev) {
      var f = ev.features && ev.features[0], c = f && porId[f.properties.c], l = c && c.lojas[f.properties.k];
      if (l) verLoja(c, l, false);
    });
    mapa.on("mouseenter", "lojas-p", function () { mapa.getCanvas().style.cursor = "pointer"; });
    mapa.on("mouseleave", "lojas-p", function () { mapa.getCanvas().style.cursor = ""; });
  }
  var lojaSel = null;
  function marcarLoja(id) {
    if (!mapa || !mapa.getSource("lojas")) return;
    if (lojaSel !== null) mapa.setFeatureState({ source: "lojas", id: lojaSel }, { sel: false });
    lojaSel = id; if (id !== null) mapa.setFeatureState({ source: "lojas", id: id }, { sel: true });
  }
  // Mostra uma loja: a cidade dela fica escolhida no painel e o balão abre em cima do pino, com o endereço.
  function verLoja(c, l, voar) {
    if (!ml || !mapa || !temPonto(l)) return;
    if (sel !== c) { sel = c; detalhar(c); marcarLista(c); realcar(c); }
    var x = l[2], onde = [x[4], x[5]];
    if (popup) popup.remove();
    var caixa = el("div", "loc-pop-in loc-pop-loja");
    caixa.appendChild(el("h3", "", l[0]));
    caixa.appendChild(el("p", "loc-pop-end", rua(x)));
    caixa.appendChild(el("p", "loc-pop-end", c.nome + ", " + c.uf + (x[2] ? ", CEP " + x[2] : "")));
    if (x[3]) { var d = String(x[3]).replace(/\D/g, ""), fone = el("a", "loc-pop-fone", x[3]); if (d.length >= 10) fone.href = "tel:+55" + d; caixa.appendChild(fone); }
    var ir = el("a", "btn azul", "Como chegar"); ir.href = noGoogle(l, c, true); ir.target = "_blank"; ir.rel = "noopener noreferrer"; ir.setAttribute("aria-label", "Como chegar a " + l[0] + ", no Google Maps, em nova aba");
    caixa.appendChild(ir);
    popup = new ml.Popup({ offset: 12, maxWidth: "300px", className: "loc-pop", focusAfterOpen: false }).setLngLat(onde).setDOMContent(caixa).addTo(mapa);
    popup.on("close", function () { popup = null; marcarLoja(null); });
    marcarLoja(c.i * 1000 + c.lojas.indexOf(l));
    if (voar) {
      mapa.flyTo({ center: onde, zoom: Math.max(mapa.getZoom(), modo === "ruas" ? 15 : 10.4), duration: calmo ? 0 : 1000, essential: false });
      if (window.innerWidth < 1000 && caixaMapa) caixaMapa.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "start" });
    }
  }
  // Nomes das cidades sem ponto de venda (só no mapa de base: no mapa de ruas os nomes já vêm dos dados).
  function nomesDasSedes() {
    if (modo !== "base") return;
    carregarSedes().then(function (s) {
      if (!mapa || mapa.getSource("sedes")) return;
      var fc = { type: "FeatureCollection", features: s.filter(function (x) { return !porId[x[4]]; }).map(function (x) { return { type: "Feature", properties: { n: x[0], p: x[5] }, geometry: { type: "Point", coordinates: [x[2], x[3]] } }; }) };
      mapa.addSource("sedes", { type: "geojson", data: fc });
      mapa.addLayer({ id: "nome-sede", type: "symbol", source: "sedes", minzoom: 7.2, layout: { "text-field": ["get", "n"], "text-font": ["Poppins Regular"], "text-size": 11, "symbol-sort-key": ["get", "p"], "text-max-width": 7, "text-padding": 4 }, paint: Object.assign({ "text-color": "rgba(255,255,255,0.56)" }, HALO) }, "grupos-halo");
    });
  }
  // Divisas dos municípios de Minas e do Espírito Santo: desenhadas no mapa de base e usadas para realçar a cidade escolhida.
  function trazerMunicipios() {
    if (comMunicipios || !mapa) return Promise.resolve();
    comMunicipios = true;
    return ler(base + "mapa/municipios.json", 20000).then(function (m) {
      if (!mapa || mapa.getSource("municipios")) return;
      var antes = modo === "base" ? "rodovias-3" : "grupos-halo";
      mapa.addSource("municipios", { type: "geojson", data: m });
      if (modo === "base") mapa.addLayer({ id: "municipios-l", type: "line", source: "municipios", minzoom: 6.6, paint: { "line-color": "rgba(255,255,255,0.13)", "line-width": 0.8 } }, antes);
      mapa.addLayer({ id: "municipio-sel", type: "fill", source: "municipios", paint: { "fill-color": AMARELO, "fill-opacity": ["case", ESCOLHIDO, 0.16, 0] } }, antes);
      mapa.addLayer({ id: "municipio-sel-l", type: "line", source: "municipios", paint: { "line-color": AMARELO, "line-width": 2, "line-opacity": ["case", ESCOLHIDO, 0.95, 0] } }, antes);
      if (realcado) mapa.setFeatureState({ source: "municipios", id: realcado.id }, { sel: true });
    }).catch(function () { comMunicipios = false; });
  }
  function realcar(c) {
    if (!mapa || !mapa.getSource("pontos")) { realcado = c; return; }
    if (realcado) { mapa.setFeatureState({ source: "pontos", id: realcado.id }, { sel: false }); if (mapa.getSource("municipios")) mapa.setFeatureState({ source: "municipios", id: realcado.id }, { sel: false }); }
    realcado = c;
    if (!c) return;
    mapa.setFeatureState({ source: "pontos", id: c.id }, { sel: true });
    if (mapa.getSource("municipios")) mapa.setFeatureState({ source: "municipios", id: c.id }, { sel: true }); else trazerMunicipios();
  }
  function irPara(c) {
    var alvo = modo === "ruas" ? (c.n >= 50 ? 10.6 : c.n >= 10 ? 11.4 : 12.2) : 8.6;
    mapa.flyTo({ center: [c.lon, c.lat], zoom: Math.max(mapa.getZoom(), alvo), duration: calmo ? 0 : 1100, essential: false });
  }
  function abrirPopup(c) {
    if (!ml || !mapa) return;
    if (popup) popup.remove();
    var caixa = el("div", "loc-pop-in");
    caixa.appendChild(el("h3", "", c.nome + ", " + c.uf));
    caixa.appendChild(el("p", "loc-pop-n", conta(c.n, "ponto de venda", "pontos de venda")));
    var ul = el("ul");
    c.lojas.slice(0, 3).forEach(function (l) { ul.appendChild(el("li", "", l[0] + (l[1] ? " (" + l[1] + ")" : ""))); });
    if (c.lojas.length > 3) ul.appendChild(el("li", "resto", "e mais " + conta(c.lojas.length - 3, "nome", "nomes")));
    caixa.appendChild(ul);
    var ver = el("button", "btn azul", "Ver as lojas"); ver.type = "button";
    ver.addEventListener("click", function () { var h = detalhe.querySelector(".loc-cidade"); if (h) { h.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" }); h.focus({ preventScroll: true }); } });
    caixa.appendChild(ver);
    popup = new ml.Popup({ offset: 14, maxWidth: "290px", className: "loc-pop", focusAfterOpen: false }).setLngLat([c.lon, c.lat]).setDOMContent(caixa).addTo(mapa);
    popup.on("close", function () { popup = null; });
  }
  function marcarVoce(lugar) {
    if (voce) { voce.remove(); voce = null; }
    if (!ml || !mapa || !lugar || lugar.lon === null) return;
    var ponto = el("span", "loc-voce"); ponto.setAttribute("aria-label", lugar.nome ? "Região de " + lugar.nome : "Sua região"); ponto.setAttribute("role", "img");
    voce = new ml.Marker({ element: ponto }).setLngLat([lugar.lon, lugar.lat]).addTo(mapa);
  }

  function ligarMapa(estilo, creditos) {
    mapa = new ml.Map({
      container: tela, style: estilo, bounds: CASA, fitBoundsOptions: { padding: margem(40) }, minZoom: 3, maxZoom: modo === "ruas" ? 17.5 : 10.6,
      maxBounds: [[-92, -48], [-18, 18]], dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0, rollEnabled: false, renderWorldCopies: false,
      attributionControl: false, fadeDuration: calmo ? 0 : 200,
      locale: { "Map.Title": "Mapa dos pontos de venda", "AttributionControl.ToggleAttribution": "Mostrar ou esconder os créditos do mapa", "Popup.Close": "Fechar", "Marker.Title": "Marcador", "NavigationControl.ZoomIn": "Aproximar", "NavigationControl.ZoomOut": "Afastar" }
    });
    raiz.mapa = mapa;     // para os testes automáticos (ferramentas/teste-mapa.cjs) e para quem for depurar
    // Se o mapa não terminar de abrir (algum navegador barra uma parte dele), a página não fica esperando para sempre:
    // o mapa de ruas dá lugar ao mapa de base e, se nem ele abrir, fica a lista de cidades com o aviso.
    clearTimeout(vigia);
    vigia = setTimeout(function () {
      var eraRuas = modo === "ruas";
      if (popup) { try { popup.remove(); } catch (e) {} popup = null; }
      try { mapa.remove(); } catch (e) {}
      mapa = null; raiz.mapa = null; voce = null; comMunicipios = false; lojaSel = null;
      if (eraRuas) abrirBase().catch(function (e) { semMapa(e && e.message); });
      else semMapa("o mapa não terminou de abrir");
    }, ESPERA_MAPA);
    mapa.addControl(new ml.AttributionControl({ compact: true, customAttribution: creditos || undefined }), "bottom-left");
    if (mapa.touchZoomRotate && mapa.touchZoomRotate.disableRotation) mapa.touchZoomRotate.disableRotation();
    if (mapa.keyboard && mapa.keyboard.disableRotation) mapa.keyboard.disableRotation();
    mapa.on("load", function () {
      clearTimeout(vigia);
      camadasDosPinos(); camadasDasLojas(); nomesDasSedes();
      estado("");
      raiz.setAttribute("data-mapa", modo);
      // Só na prévia de aprovação: avisa que as ruas entram no site publicado (a prévia não abre mapas de outros endereços).
      var leg = cfg.previa && modo === "base" && document.querySelector(".loc-legenda");
      if (leg && !leg.querySelector(".so-previa")) leg.appendChild(el("span", "so-previa", "Nesta prévia o mapa mostra cidades, rodovias e limites dos municípios. No site publicado ele abre também as ruas."));
      if (realcado) { var r = realcado; realcado = null; realcar(r); }
      if (pendente) { var c = pendente; pendente = null; irPara(c); abrirPopup(c); }
      if (modo === "base") setTimeout(trazerMunicipios, 400);
      mapa.on("click", "grupos", function (ev) {
        var f = ev.features && ev.features[0]; if (!f) return;
        mapa.getSource("pontos").getClusterExpansionZoom(f.properties.cluster_id).then(function (z) { mapa.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.4, mapa.getMaxZoom()), duration: calmo ? 0 : 600 }); }).catch(function () {});
      });
      mapa.on("click", "pinos", function (ev) { var f = ev.features && ev.features[0], c = f && porId[f.properties.id]; if (c) escolher(c, { rolar: false }); });
      ["grupos", "pinos"].forEach(function (id) {
        mapa.on("mouseenter", id, function () { mapa.getCanvas().style.cursor = "pointer"; });
        mapa.on("mouseleave", id, function () { mapa.getCanvas().style.cursor = ""; });
      });
    });
    mapa.on("error", function (ev) { if (window.console && ev && ev.error) console.warn("Mapa:", ev.error.message || ev.error); });
    if (!ouvindoTela) { ouvindoTela = true; window.addEventListener("dular:tela", function () { if (mapa && tela.offsetParent !== null) mapa.resize(); }); }
  }
  function abrirBase() {
    modo = "base";
    return ler(base + "mapa/base.json", 20000).then(function (b) { ligarMapa(estiloBase(b), "Mapa: Natural Earth e IBGE"); });
  }
  function abrirRuas() {
    var onde = cfg.mapa && cfg.mapa.ruas;
    if (cfg.previa || !onde) return Promise.reject(new Error("sem mapa de ruas"));
    return Promise.all([ler(onde, 6000), ler(base + "mapa/ruas.json", 12000), ler(base + "mapa/area.json", 12000)]).then(function (r) {
      var tj = r[0]; if (!tj || !tj.tiles || !tj.tiles.length) throw new Error("resposta sem endereços de mapa");
      modo = "ruas";
      ligarMapa(estiloRuas(r[1], { type: "vector", tiles: tj.tiles, minzoom: tj.minzoom || 0, maxzoom: tj.maxzoom || 14, attribution: tj.attribution || "© OpenStreetMap" }, r[2]));
    });
  }
  function semMapa(motivo) {
    estado("Não foi possível abrir o mapa neste navegador. A lista de cidades funciona normalmente.", true);
    raiz.setAttribute("data-mapa", "sem");
    if (window.console) console.warn("Mapa:", motivo);
  }
  function trazerMotor() {
    return new Promise(function (ok, falha) {
      if (window.DULAR_ML) return ok(window.DULAR_ML);
      var folha = document.createElement("link"); folha.rel = "stylesheet"; folha.href = base + "vendor/maplibre/maplibre-gl.css"; document.head.appendChild(folha);
      var s = document.createElement("script"); s.type = "module"; s.src = base + "vendor/maplibre/carregar.js";
      var prazo = setTimeout(function () { falha(new Error("o mapa não carregou a tempo")); }, 25000);
      window.addEventListener("dular:ml", function () { clearTimeout(prazo); ok(window.DULAR_ML); }, { once: true });
      s.onerror = function () { clearTimeout(prazo); falha(new Error("arquivo do mapa não encontrado")); };
      document.head.appendChild(s);
    });
  }
  function iniciar() {
    if (iniciou || tela.offsetParent === null) return;
    iniciou = true;
    var c = document.createElement("canvas"), gl = null;
    try { gl = c.getContext("webgl2") || c.getContext("webgl"); } catch (e) {}
    if (!gl || !("noModule" in document.createElement("script"))) { semMapa("sem WebGL ou sem módulos"); return; }
    estado("Carregando o mapa…");
    trazerMotor().then(function (m) {
      ml = m;
      return abrirRuas().catch(function () { return abrirBase(); });
    }).catch(function (e) { semMapa(e && e.message); });
  }

  // ---------- Ligações ----------
  [].forEach.call(raiz.querySelectorAll("[data-zoom]"), function (b) {
    b.addEventListener("click", function () {
      if (!mapa) return;
      var q = b.getAttribute("data-zoom");
      if (q === "+") mapa.zoomIn({ duration: calmo ? 0 : 300 }); else if (q === "-") mapa.zoomOut({ duration: calmo ? 0 : 300 });
      else mapa.fitBounds(CASA, { padding: margem(40), duration: calmo ? 0 : 900 });
    });
  });
  lista.addEventListener("click", function (ev) {
    var b = ev.target.closest ? ev.target.closest("button[data-id]") : null, c = b && porId[b.getAttribute("data-id")];
    if (c) escolher(c, { foco: true });
  });
  if (campo) campo.addEventListener("input", function () { if (resultados.getAttribute("data-vista") !== "lista") voltar(false); filtrar(/^\s*\d/.test(campo.value) ? "" : campo.value); });
  if (form) form.addEventListener("submit", function (ev) { ev.preventDefault(); buscar(campo ? campo.value : ""); });

  var dados = cfg.lojas ? Promise.resolve(cfg.lojas) : ler(base + "lojas.json");
  dados.then(function (d) {
    montar(d);
    var q = /[?&]cidade=([^&#]+)/.exec(location.search);
    if (q && campo) { campo.value = decodeURIComponent(q[1].replace(/\+/g, " ")).slice(0, 60); buscar(campo.value); }
    if ("IntersectionObserver" in window) {
      var olho = new IntersectionObserver(function (it) { if (it.some(function (x) { return x.isIntersecting; })) { olho.disconnect(); iniciar(); } }, { rootMargin: "300px" });
      olho.observe(tela);
    } else iniciar();
    window.addEventListener("dular:tela", function () { if (!iniciou) iniciar(); });
  }).catch(function () { if (resumo) resumo.textContent = "Não foi possível carregar a lista de lojas agora. Tente de novo em instantes."; });
})();
