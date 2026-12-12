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

  // ---------- Do tanque à gôndola: o caminhão anda quando a faixa entra na tela (ou com o dedo, no tablet) ----------
  $$("[data-cena=jornada]").forEach(function (el) {
    var via = $(".j-etapas", el), etapas = $$(".j-etapas li", el);
    var aplicar = function (p) {
      el.style.setProperty("--p", p.toFixed(4));
      var n = Math.round(p * (etapas.length - 1));
      etapas.forEach(function (li, k) { li.classList.toggle("ativa", k <= n); });
    };
    var deLado = function () { return fmt === "tablet" && via.scrollWidth > via.clientWidth + 4; };
    if (calmo) { aplicar(1); return; }
    cenas.push(function (vh) {
      if (deLado()) return;
      var r = via.getBoundingClientRect(); if (!r.height || r.top > vh || r.bottom < 0) return;
      aplicar(fmt === "celular" ? clamp((vh * 0.62 - r.top) / r.height) : clamp((vh * 0.92 - r.top) / (vh * 0.5)));
    });
    via.addEventListener("scroll", function () {
      if (!deLado()) return;
      var m = via.scrollWidth - via.clientWidth; aplicar(m > 0 ? clamp(via.scrollLeft / m) : 0);
    }, { passive: true });
    etapas.forEach(function (li) { li.addEventListener("click", function () { if (deLado()) via.scrollTo({ left: li.offsetLeft - via.offsetLeft, behavior: "smooth" }); }); });
    aplicar(0);
  });

  // ---------- Texto que acende conforme a rolagem ----------
  // Quem usa leitor de tela recebe a frase inteira; as palavras soltas ficam só para os olhos.
  var leitor = function (el, texto) { var s = document.createElement("span"); s.className = "so-leitor"; s.textContent = texto; el.appendChild(s); };
  $$("[data-scrub]").forEach(function (el) {
    var texto = el.textContent.trim(), palavras = texto.split(/[ \t\n\r]+/);          // o espaço fixo (&nbsp;) mantém "1 litro" junto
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
    var texto = el.textContent.trim(), palavras = texto.split(/[ \t\n\r]+/);          // o espaço fixo (&nbsp;) mantém "1 litro" junto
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

  // ---------- Observador: títulos e contadores começam quando aparecem ----------
  if ("IntersectionObserver" in window) {
    var olho = new IntersectionObserver(function (itens) {
      itens.forEach(function (it) {
        if (!it.isIntersecting) return;
        var el = it.target; olho.unobserve(el);
        if (el.hasAttribute("data-palavras")) el.classList.add("visto");
        if (el.hasAttribute("data-conta") && !calmo) contar(el);
      });
    }, { threshold: 0.2 });
    $$("[data-palavras],[data-conta]").forEach(function (el) { olho.observe(el); });
  } else {
    $$("[data-palavras]").forEach(function (el) { el.classList.add("visto"); });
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
