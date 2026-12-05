// Imersão do site DULAR: cenas de rolagem e interações.
// Cada formato tem o seu comportamento: celular (toque e deslize), tablet (deslize lateral) e computador (cenas fixas e mouse).
// Quem pede menos movimento no sistema recebe a página sem cenas fixas e sem animação.
(function () {
  "use strict";
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());
  var doc = document.documentElement;
  var mm = window.matchMedia;
  var calmo = mm("(prefers-reduced-motion: reduce)").matches;
  var fino = mm("(hover: hover) and (pointer: fine)").matches;
  var base = ((document.currentScript && document.currentScript.src) || "").replace(/imersao\.js.*$/, "");
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var norm = function (s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); };
  var rota = function (c) {
    if (!cfg.previa) return c;
    return "#" + (c === "/" ? "inicio" : c.replace(/^\/|\/$/g, "").replace(/^produtos\/(.+)$/, "produto-$1").replace(/\//g, "-"));
  };
  // Mesmo critério do <head>: celular até 699px; computador só com mouse, 1100px de largura e 600px de altura.
  var formato = function () { var w = window.innerWidth; return w < 700 ? "celular" : (w < 1100 || !fino || window.innerHeight < 600) ? "tablet" : "computador"; };
  var fmt = formato();
  var comCenas = !calmo;
  var fixo = function () { return fmt === "computador" && comCenas; };

  // ---------- Motor: um único laço por quadro ----------
  var cenas = [], pendente = false;
  function quadro() { pendente = false; var vh = window.innerHeight; for (var i = 0; i < cenas.length; i++) cenas[i](vh); }
  function pedir() { if (!pendente) { pendente = true; requestAnimationFrame(quadro); } }
  var topo = $(".topo");
  function medir() {
    fmt = formato(); doc.setAttribute("data-formato", fmt);
    if (topo && topo.offsetHeight) doc.style.setProperty("--topo-h", topo.offsetHeight + "px");
    pedir();
  }
  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("dular:tela", medir);
  window.addEventListener("load", medir);
  window.addEventListener("resize", medir);
  medir();

  // ---------- Progresso de leitura (as três linhas da marca) e cabeçalho que some ao descer ----------
  var prog = $(".progresso"), menu = $("#menu"), ultimoY = window.scrollY;
  cenas.push(function () {
    var max = doc.scrollHeight - window.innerHeight, y = window.scrollY;
    if (prog) prog.style.setProperty("--pg", max > 0 ? (y / max).toFixed(4) : "0");
    if (topo && Math.abs(y - ultimoY) > 6) {
      topo.classList.toggle("some", y > ultimoY && y > 320 && !(menu && menu.classList.contains("aberto")));
      ultimoY = y;
    }
  });

  // ---------- Capa: coreografia ligada à rolagem ----------
  $$("[data-cena=capa]").forEach(function (el) {
    if (!calmo) cenas.push(function (vh) {
      var r = el.getBoundingClientRect(); if (!r.height) return;
      var sobra = r.height - vh;
      el.style.setProperty("--p", clamp(sobra > 80 ? -r.top / sobra : -r.top / r.height).toFixed(4));
    });
    requestAnimationFrame(function () { el.classList.add("pronta"); });
  });

  // ---------- Painéis empilhados: o próximo sobe em arco por cima do anterior ----------
  var paineis = $$("[data-painel]");
  if (paineis.length && comCenas) cenas.push(function (vh) {
    var ps = paineis.map(function (el) { var r = el.getBoundingClientRect(); return r.height ? clamp((vh - r.top) / vh) : 1; });
    paineis.forEach(function (el, i) {
      var prox = paineis[i + 1];
      el.style.setProperty("--p", ps[i].toFixed(4));
      el.style.setProperty("--q", prox && prox.parentNode === el.parentNode ? ps[i + 1].toFixed(4) : "0");
    });
  });

  // ---------- Amaciantes: cena fixa no computador, deslize lateral no toque ----------
  var CORES_AM = ["#10206B", "#A3125F", "#0E5FA8", "#2A2112"];
  $$("[data-cena=amaciante]").forEach(function (el) {
    var palco = $(".am-palco", el), itens = $$(".am-item", el), pontos = $$(".am-pontos i", el), nomes = $$(".am-nomes button", el), fantasma = $(".am-fantasma", el), atual = -1, relogio;
    var ativar = function (i) {
      if (i === atual) return; atual = i;
      el.setAttribute("data-ativo", i); el.style.setProperty("--i", i);
      doc.style.setProperty("--am-cor", CORES_AM[i] || CORES_AM[0]);
      itens.forEach(function (it, k) { it.classList.toggle("ativo", k === i); });
      pontos.forEach(function (pt, k) { pt.classList.toggle("on", k === i); });
      nomes.forEach(function (b, k) { b.classList.toggle("on", k === i); b.setAttribute("aria-current", k === i ? "true" : "false"); });
      if (fantasma) {
        fantasma.classList.add("troca"); clearTimeout(relogio);
        relogio = setTimeout(function () { fantasma.textContent = itens[i].getAttribute("data-nome") || ""; fantasma.classList.remove("troca"); }, 200);
      }
    };
    var irPara = function (i) {
      if (fixo()) {
        var sobra = el.offsetHeight - window.innerHeight;
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + sobra * ((i + 0.5) / itens.length), behavior: "smooth" });
      } else {
        palco.scrollTo({ left: itens[i].offsetLeft - (palco.clientWidth - itens[i].offsetWidth) / 2, behavior: calmo ? "auto" : "smooth" });
      }
    };
    ativar(0);
    itens.forEach(function (it, k) { it.addEventListener("click", function () { if (k !== atual) irPara(k); }); });
    nomes.forEach(function (b, k) { b.addEventListener("click", function () { irPara(k); }); });
    cenas.push(function (vh) {
      if (!fixo()) return;
      var r = el.getBoundingClientRect(), sobra = r.height - vh; if (sobra < 80) return;
      ativar(Math.min(itens.length - 1, Math.floor(clamp(-r.top / sobra) * itens.length)));
    });
    palco.addEventListener("scroll", function () {
      if (fixo()) return;
      var meio = palco.scrollLeft + palco.clientWidth / 2, melhor = 0, dist = 1e9;
      itens.forEach(function (it, k) { var m = it.offsetLeft + it.offsetWidth / 2, d = Math.abs(m - meio); if (d < dist) { dist = d; melhor = k; } });
      ativar(melhor);
    }, { passive: true });
  });

  // ---------- Do tanque à gôndola: o caminhão acompanha a rolagem (ou o dedo, no tablet) ----------
  $$("[data-cena=jornada]").forEach(function (el) {
    var via = $(".j-etapas", el), caixa = $(".j-via", el), etapas = $$(".j-etapas li", el);
    var aplicar = function (p) {
      el.style.setProperty("--p", p.toFixed(4));
      var n = Math.round(p * (etapas.length - 1));
      etapas.forEach(function (li, k) { li.classList.toggle("ativa", k <= n); });
    };
    if (calmo) aplicar(1);
    cenas.push(function (vh) {
      var r = el.getBoundingClientRect(); if (!r.height) return;
      if (fixo()) {
        var sobra = r.height - vh; if (sobra < 80) return;
        var p = clamp(-r.top / sobra);
        via.style.transform = "translate3d(" + (-(Math.max(0, via.scrollWidth - caixa.clientWidth + 48)) * p).toFixed(1) + "px,0,0)";
        aplicar(p);
      } else {
        via.style.transform = "";
        if (fmt === "celular" && !calmo) { var rv = via.getBoundingClientRect(); aplicar(clamp((vh * 0.62 - rv.top) / rv.height)); }
      }
    });
    via.addEventListener("scroll", function () {
      if (fixo() || fmt === "celular") return;
      var m = via.scrollWidth - via.clientWidth; aplicar(m > 0 ? clamp(via.scrollLeft / m) : 0);
    }, { passive: true });
    etapas.forEach(function (li) { li.addEventListener("click", function () { if (!fixo() && fmt !== "celular") via.scrollTo({ left: li.offsetLeft - via.offsetLeft, behavior: calmo ? "auto" : "smooth" }); }); });
    aplicar(0);
  });

  // ---------- Texto que acende conforme a rolagem ----------
  // Quem usa leitor de tela recebe a frase inteira; as palavras soltas ficam só para os olhos.
  var leitor = function (el, texto) { var s = document.createElement("span"); s.className = "so-leitor"; s.textContent = texto; el.appendChild(s); };
  $$("[data-scrub]").forEach(function (el) {
    var texto = el.textContent.trim(), palavras = texto.split(/\s+/);
    el.textContent = ""; leitor(el, texto);
    palavras.forEach(function (w, k) { var s = document.createElement("span"); s.textContent = w; s.setAttribute("aria-hidden", "true"); el.appendChild(s); if (k < palavras.length - 1) el.appendChild(document.createTextNode(" ")); });
    var sp = $$("span[aria-hidden]", el);
    if (calmo) { sp.forEach(function (s) { s.classList.add("on"); }); return; }
    cenas.push(function (vh) {
      var r = el.getBoundingClientRect(); if (!r.height || r.top > vh || r.bottom < 0) return;
      var n = Math.round(clamp((vh * 0.84 - r.top) / (r.height + vh * 0.28)) * sp.length);
      sp.forEach(function (s, k) { s.classList.toggle("on", k < n); });
    });
  });

  // ---------- Títulos que entram palavra por palavra ----------
  if (!calmo) $$("[data-palavras]").forEach(function (el) {
    var texto = el.textContent.trim(), palavras = texto.split(/\s+/);
    el.textContent = ""; leitor(el, texto);
    palavras.forEach(function (w, k) {
      var fora = document.createElement("span"), dentro = document.createElement("span");
      fora.className = "pal"; fora.setAttribute("aria-hidden", "true"); dentro.textContent = w; dentro.style.transitionDelay = (k * 60) + "ms";
      fora.appendChild(dentro); el.appendChild(fora);
      if (k < palavras.length - 1) el.appendChild(document.createTextNode(" "));
    });
  });

  // ---------- Números que contam ----------
  function contar(el) {
    var alvo = +el.getAttribute("data-conta"), suf = el.getAttribute("data-suf") || "", cru = el.hasAttribute("data-cru"), t0 = performance.now();
    (function passo(t) {
      var k = clamp((t - t0) / 1600); k = 1 - Math.pow(1 - k, 3);
      var v = Math.round(alvo * k);
      el.textContent = (cru ? v : v.toLocaleString("pt-BR")) + suf;
      if (k < 1) requestAnimationFrame(passo);
    })(t0);
  }

  // ---------- Mapa de pontos das cidades (sem contagem: só o porte de cada ponto) ----------
  var dados = cfg.cidades || null, pedindo = false, fila = [];
  function carregar(fn) {
    if (dados) return fn(dados);
    fila.push(fn); if (pedindo) return; pedindo = true;
    fetch(base + "cidades.json").then(function (r) { return r.json(); }).then(function (d) { dados = d; fila.forEach(function (f) { f(d); }); fila = []; }).catch(function () {});
  }
  var LON0 = -51.6, LON1 = -39.4, LAT0 = -25.2, LAT1 = -14.4, FAB = [-44.09, -19.77], RAIO = [0, 2.6, 4, 6.5, 10.5, 16, 24];
  function desenhar(cv, d, k, foco) {
    var w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1), mini = w < 460;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var cx = cv.getContext("2d"); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    var X = function (lon) { return (lon - LON0) / (LON1 - LON0) * w; }, Y = function (lat) { return (LAT1 - lat) / (LAT1 - LAT0) * h; };
    var fx = X(FAB[0]), fy = Y(FAB[1]), alcance = Math.max(w, h) * 0.95;
    cx.strokeStyle = "rgba(231,51,55,.22)"; cx.lineWidth = 1;
    for (var o = 1; o <= 3; o++) { cx.beginPath(); cx.arc(fx, fy, alcance * k * o / 3, 0, 6.3); cx.stroke(); }
    var pts = d.c.filter(function (c) { return c.length > 3 && c[3] >= LON0 && c[3] <= LON1 && c[4] >= LAT0 && c[4] <= LAT1; });
    var caixas = [], rotulos = [];
    pts.slice().reverse().forEach(function (c) {
      var x = X(c[3]), y = Y(c[4]), dist = Math.hypot(x - fx, y - fy) / alcance, a = clamp((k * 1.12 - dist) * 6);
      if (a <= 0) return;
      var eFoco = !!foco && foco[0] === c[0] && foco[1] === c[1];
      var r = (RAIO[c[2]] || 3) * (0.6 + 0.4 * a) * (mini ? 0.72 : 1) * (eFoco ? 1.5 : 1);
      cx.beginPath(); cx.arc(x, y, Math.max(r, eFoco ? 7 : 0), 0, 6.3);
      cx.fillStyle = eFoco ? "rgba(255,204,41," + a + ")" : "rgba(10,63,168," + (0.5 * a) + ")"; cx.fill();
      cx.lineWidth = eFoco ? 3 : 1; cx.strokeStyle = eFoco ? "rgba(20,33,61,.9)" : "rgba(10,63,168," + (0.9 * a) + ")"; cx.stroke();
      if (a > 0.9 && (eFoco || c[2] >= (mini ? 4 : 3))) rotulos.push([eFoco ? 9 : c[2], c[0], x, y, Math.max(r, 7)]);
    });
    // rótulos: os maiores primeiro; um nome só entra se não encostar em outro já escrito
    cx.font = "500 " + (mini ? 10.5 : 12.5) + "px Poppins, sans-serif"; cx.fillStyle = "rgba(20,33,61,.92)";
    rotulos.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (t) {
      var lw = cx.measureText(t[1]).width, dir = t[2] > w * 0.7, x0 = dir ? t[2] - t[4] - 5 - lw : t[2] + t[4] + 5, y0 = t[3] - 8;
      if (x0 < 2 || x0 + lw > w - 2) return;
      for (var i = 0; i < caixas.length; i++) { var b = caixas[i]; if (x0 < b[0] + b[2] + 6 && x0 + lw + 6 > b[0] && y0 < b[1] + 16 && y0 + 16 > b[1]) return; }
      caixas.push([x0, y0, lw]); cx.textAlign = "left"; cx.fillText(t[1], x0, t[3] + 4);
    });
    cx.beginPath(); cx.arc(fx, fy, 6, 0, 6.3); cx.fillStyle = "#E73337"; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = "#fff"; cx.stroke();
  }
  function animarMapa(cv, d) {
    if (calmo) { cv.setAttribute("data-pronto", "1"); return desenhar(cv, d, 1); }
    var t0 = performance.now();
    (function passo(t) { var k = clamp((t - t0) / 2400); desenhar(cv, d, 1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(passo); else cv.setAttribute("data-pronto", "1"); })(t0);
  }
  window.addEventListener("resize", function () { if (dados) $$("canvas[data-mapa][data-pronto]").forEach(function (cv) { desenhar(cv, dados, 1); }); });

  // ---------- Onde encontrar: busca por cidade ----------
  var campoCid = $("#cidade-campo");
  if (campoCid) {
    var listaCid = $("#cidade-lista"), resumoCid = $("#cidade-resumo"), cvCid = $("canvas[data-mapa]", campoCid.closest("section"));
    var buscarCid = function (texto) {
      carregar(function (d) {
        var t = norm(texto); listaCid.textContent = "";
        if (t.length < 2) { resumoCid.textContent = "Digite o nome da sua cidade."; if (cvCid && cvCid.hasAttribute("data-pronto")) desenhar(cvCid, d, 1); return; }
        var ach = d.c.filter(function (c) { return norm(c[0]).indexOf(t) === 0; }).concat(d.c.filter(function (c) { return norm(c[0]).indexOf(t) > 0; })).slice(0, 8);
        if (!ach.length) { resumoCid.textContent = "Ainda não encontramos clientes nessa cidade. Fale com o SAC e a gente indica onde encontrar a DULAR mais perto de você."; if (cvCid && cvCid.hasAttribute("data-pronto")) desenhar(cvCid, d, 1); return; }
        resumoCid.textContent = ach.length === 1 ? "Tem DULAR aí." : "Cidades encontradas:";
        ach.forEach(function (c) {
          var li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span");
          b.textContent = c[0] + ", " + c[1]; s.textContent = "✓ Tem DULAR";
          li.appendChild(b); li.appendChild(s); listaCid.appendChild(li);
        });
        if (cvCid) { cvCid.setAttribute("data-pronto", "1"); desenhar(cvCid, d, 1, ach[0]); }
      });
    };
    campoCid.addEventListener("input", function () { buscarCid(campoCid.value); });
    $$("[data-cidade]").forEach(function (b) { b.addEventListener("click", function () { campoCid.value = b.getAttribute("data-cidade"); buscarCid(campoCid.value); }); });
  }

  // ---------- Observador: títulos, contadores e mapas começam quando aparecem ----------
  if ("IntersectionObserver" in window) {
    var olho = new IntersectionObserver(function (itens) {
      itens.forEach(function (it) {
        if (!it.isIntersecting) return;
        var el = it.target; olho.unobserve(el);
        if (el.hasAttribute("data-palavras")) el.classList.add("visto");
        if (el.hasAttribute("data-conta") && !calmo) contar(el);
        if (el.hasAttribute("data-mapa")) carregar(function (d) { animarMapa(el, d); });
      });
    }, { threshold: 0.2 });
    $$("[data-palavras],[data-conta],canvas[data-mapa]").forEach(function (el) { olho.observe(el); });
  } else {
    $$("[data-palavras]").forEach(function (el) { el.classList.add("visto"); });
    $$("canvas[data-mapa]").forEach(function (el) { carregar(function (d) { animarMapa(el, d); }); });
  }

  // ---------- Chave "Para sua casa / Para o seu negócio" ----------
  var chaves = $$("[data-publico]");
  function publico(p, mover) {
    chaves.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-publico") === p)); });
    $$("[data-so]").forEach(function (el) { el.hidden = el.getAttribute("data-so") !== p; if (!el.hidden && el.hasAttribute("data-palavras")) el.classList.add("visto"); });
    if (mover) {
      var ref = $(".video-inst") || $(".capa-c");
      if (ref) $$('[data-grupo="' + p + '"]').forEach(function (s) { ref.after(s); ref = s; });
    }
    try { localStorage.setItem("dular-publico", p); } catch (e) {}
    pedir();
  }
  if (chaves.length) {
    chaves.forEach(function (b) { b.addEventListener("click", function () { publico(b.getAttribute("data-publico"), true); }); });
    var salvo = null; try { salvo = localStorage.getItem("dular-publico"); } catch (e) {}
    if (salvo === "negocio") publico("negocio", true);
  }

  // ---------- Limpeza por ambiente (abas) ----------
  $$(".amb-lista").forEach(function (lista) {
    var sec = lista.closest("section"), abas = $$("[role=tab]", lista);
    var escolher = function (b, foco) {
      abas.forEach(function (x) {
        var on = x === b; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1;
        var p = document.getElementById(x.getAttribute("aria-controls")); if (p) p.hidden = !on;
      });
      sec.setAttribute("data-amb-ativo", b.getAttribute("data-amb"));
      if (foco) b.focus();
    };
    abas.forEach(function (b, i) {
      b.addEventListener("click", function () { escolher(b); });
      if (fino) b.addEventListener("pointerenter", function () { if (fmt === "computador") escolher(b); });
      b.addEventListener("keydown", function (ev) {
        var d = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 0;
        if (d) { ev.preventDefault(); escolher(abas[(i + d + abas.length) % abas.length], true); }
      });
    });
  });

  // ---------- Espuma da capa: uma esponja limpa o vidro e revela os produtos ----------
  var espuma = $("canvas.espuma");
  if (espuma && calmo) espuma.remove();
  if (espuma && !calmo) (function () {
    var cx = espuma.getContext("2d"), pai = espuma.parentNode, w = pai.clientWidth, h = pai.clientHeight, vivo = true, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) { espuma.remove(); return; }
    var limpar = function (x, y, r) {
      cx.globalCompositeOperation = "destination-out";
      var g = cx.createRadialGradient(x, y, r * 0.25, x, y, r); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 6.3); cx.fill(); cx.globalCompositeOperation = "source-over";
    };
    espuma.width = Math.round(w * dpr); espuma.height = Math.round(h * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var fundo = cx.createLinearGradient(0, 0, 0, h); fundo.addColorStop(0, "rgba(255,255,255,.97)"); fundo.addColorStop(1, "rgba(232,240,255,.97)");
    cx.fillStyle = fundo; cx.fillRect(0, 0, w, h);
    for (var i = 0; i < 110; i++) {
      var x = Math.random() * w, y = Math.random() * h, r = 7 + Math.random() * 44;
      var b = cx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.08, x, y, r);
      b.addColorStop(0, "rgba(255,255,255,.98)"); b.addColorStop(0.75, "rgba(220,232,255,.30)"); b.addColorStop(1, "rgba(150,184,245,.55)");
      cx.fillStyle = b; cx.beginPath(); cx.arc(x, y, r, 0, 6.3); cx.fill();
    }
    var sair = function (ms) {
      if (!vivo) return; vivo = false;
      setTimeout(function () { espuma.classList.add("fora"); setTimeout(function () { espuma.remove(); }, 950); }, ms);
    };
    var t0 = performance.now() + 420;
    (function auto(t) {
      if (!vivo) return;
      var k = (t - t0) / 1900;
      if (k > 0) { var u = Math.min(1, k); limpar(w * (1.12 - 1.24 * u), h * (0.5 + 0.36 * Math.sin(u * 10)), Math.max(w, h) * 0.24); }
      if (k < 1) requestAnimationFrame(auto); else sair(400);
    })(performance.now());
    if (fino) pai.addEventListener("pointermove", function (ev) { if (!vivo) return; var rr = espuma.getBoundingClientRect(); limpar(ev.clientX - rr.left, ev.clientY - rr.top, 110); });
    window.addEventListener("scroll", function rolou() { if (window.scrollY > 40) { window.removeEventListener("scroll", rolou); sair(0); } }, { passive: true });
  })();

  // ---------- Inclinação da embalagem com o mouse (só no computador) ----------
  if (fino && !calmo) $$("[data-tilt]").forEach(function (el) {
    el.addEventListener("pointermove", function (ev) {
      var r = el.getBoundingClientRect();
      el.style.setProperty("--ry", (((ev.clientX - r.left) / r.width - 0.5) * 16).toFixed(2) + "deg");
      el.style.setProperty("--rx", (-((ev.clientY - r.top) / r.height - 0.5) * 10).toFixed(2) + "deg");
    });
    el.addEventListener("pointerleave", function () { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); });
  });

  // ---------- Barra do produto: aparece quando o título sai da tela ----------
  var subs = $$("[data-sub]");
  if (subs.length) cenas.push(function () {
    subs.forEach(function (s) {
      var sec = s.nextElementSibling, h = sec && $("h1", sec);
      s.classList.toggle("visivel", !!(h && h.offsetParent && h.getBoundingClientRect().bottom < 0));
    });
  });

  // ---------- Busca de produtos ----------
  var tela = $("#busca"), bCampo = $("#busca-campo"), bLista = $("#busca-lista");
  if (tela && bCampo && bLista) {
    var quemAbriu = null;
    // Com a busca aberta, o resto da página fica inerte: o Tab não sai da janela.
    var inerte = function (sim) {
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (el === tela) return;
        if (sim && !el.hasAttribute("inert")) { el.setAttribute("inert", ""); el.setAttribute("data-inerte", ""); }
        if (!sim && el.hasAttribute("data-inerte")) { el.removeAttribute("inert"); el.removeAttribute("data-inerte"); }
      });
    };
    var fecharBusca = function () { tela.hidden = true; inerte(false); doc.classList.remove("travado"); if (quemAbriu && quemAbriu.focus) quemAbriu.focus(); };
    var mostrarBusca = function (texto) {
      var t = norm(texto); bLista.textContent = "";
      (cfg.produtos || []).filter(function (p) { return !t || norm(p[1] + " " + p[2]).indexOf(t) !== -1; }).slice(0, 8).forEach(function (p) {
        var li = document.createElement("li"), a = document.createElement("a"), tx = document.createElement("span"), b = document.createElement("b"), sm = document.createElement("small");
        a.href = rota("/produtos/" + p[0] + "/");
        if (p[3]) { var im = document.createElement("img"); im.alt = ""; im.loading = "lazy"; im.src = base + "img/" + p[0] + ".webp"; a.appendChild(im); } else a.appendChild(document.createElement("i"));
        b.textContent = p[1]; sm.textContent = p[2]; tx.appendChild(b); tx.appendChild(sm); a.appendChild(tx);
        a.addEventListener("click", fecharBusca); li.appendChild(a); bLista.appendChild(li);
      });
      if (!bLista.children.length) { var v = document.createElement("li"); v.className = "vazio"; v.textContent = "Nenhum produto encontrado."; bLista.appendChild(v); }
    };
    var abrirBusca = function () { quemAbriu = document.activeElement; tela.hidden = false; inerte(true); doc.classList.add("travado"); bCampo.value = ""; mostrarBusca(""); setTimeout(function () { bCampo.focus(); }, 40); };
    $$(".busca-botao").forEach(function (b) { b.addEventListener("click", abrirBusca); });
    $(".busca-fechar", tela).addEventListener("click", fecharBusca);
    tela.addEventListener("click", function (ev) { if (ev.target === tela) fecharBusca(); });
    bCampo.addEventListener("input", function () { mostrarBusca(bCampo.value); });
    window.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !tela.hidden) fecharBusca();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); if (tela.hidden) abrirBusca(); else fecharBusca(); }
    });
  }

  pedir();
})();
