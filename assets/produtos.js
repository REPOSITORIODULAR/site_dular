// Catálogo em seletor: linha ou ambiente, produto, embalagens e calculadora de diluição.
(function () {
  "use strict";
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function raizDe(el) { return el.closest("[data-rota]") || document.getElementById("conteudo") || document; }

  // Mostra os produtos (ou o palco) da linha escolhida.
  function ativarLinha(exp, id) {
    if (!exp.querySelector('[data-de="' + id + '"]')) return false;
    $$("[data-linha]", exp).forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-linha") === id)); });
    $$("[data-de]", exp).forEach(function (g) { g.hidden = g.getAttribute("data-de") !== id; });
    if (id.indexOf("amb-") !== 0) exp.setAttribute("data-ultima", id);
    window.dispatchEvent(new Event("dular:tela"));
    return true;
  }
  // Alterna entre "Por linha" e "Por ambiente".
  function modo(exp, m) {
    $$("[data-modo]", exp).forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-modo") === m)); });
    $$("[data-grupo-modo]", exp).forEach(function (g) { g.hidden = g.getAttribute("data-grupo-modo") !== m; });
    if (m === "linha") ativarLinha(exp, exp.getAttribute("data-ultima") || exp.getAttribute("data-inicial"));
    else {
      var grupo = exp.querySelector('[data-grupo-modo="amb"]');
      var b = grupo && (grupo.querySelector('[aria-pressed="true"]') || grupo.querySelector("[data-linha]"));
      if (b) ativarLinha(exp, b.getAttribute("data-linha"));
    }
  }
  function ir(origem, nome) {
    var raiz = raizDe(origem), alvo = nome === "explorador" ? raiz.querySelector("[data-exp]") : raiz.querySelector("#" + nome);
    if (!alvo) return;
    alvo.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "start" });
    var foco = alvo.querySelector('[data-linha][aria-pressed="true"]');
    if (foco) foco.focus({ preventScroll: true });
  }
  // Foto grande com vários modelos: um trilho que desliza (dedo, arrastar com o mouse, setas, teclado ou o seletor).
  function trilhoDe(raiz) { return raiz.querySelector("[data-trilho]"); }
  function slidesDe(tr) { return $$("[data-slide]", tr); }
  function atualDe(tr) { return Math.max(0, Math.min(slidesDe(tr).length - 1, Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)))); }
  function marcar(tr, i) {
    if (tr._atual === i) return;
    tr._atual = i;
    var raiz = raizDe(tr), sl = slidesDe(tr), s = sl[i]; if (!s) return;
    var f = s.getAttribute("data-slide"), leg = raiz.querySelector("[data-legenda]");
    if (leg) leg.textContent = s.getAttribute("data-rot") || "";
    $$(".pp-mini", raiz).forEach(function (m) {
      var sim = m.getAttribute("data-var") === f;
      m.setAttribute("aria-pressed", String(sim));
      if (sim && m.parentNode.scrollTo) m.parentNode.scrollTo({ left: m.offsetLeft - 40, behavior: calmo ? "auto" : "smooth" });
    });
    $$(".pp-seta", raiz).forEach(function (b) { b.disabled = +b.getAttribute("data-passo") < 0 ? i === 0 : i === sl.length - 1; });
  }
  function irPara(tr, i) {
    var n = slidesDe(tr).length; i = Math.max(0, Math.min(n - 1, i));
    tr.scrollTo({ left: i * tr.clientWidth, behavior: calmo ? "auto" : "smooth" });
    marcar(tr, i);
  }
  function prepararTrilho(tr) {
    if (tr._pronto) return; tr._pronto = true;
    var pend = false;
    tr.addEventListener("scroll", function () {
      if (pend) return; pend = true;
      requestAnimationFrame(function () { pend = false; if (!tr.classList.contains("arrastando")) marcar(tr, atualDe(tr)); });
    }, { passive: true });
    tr.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowRight") { irPara(tr, atualDe(tr) + 1); ev.preventDefault(); }
      if (ev.key === "ArrowLeft") { irPara(tr, atualDe(tr) - 1); ev.preventDefault(); }
    });
    // No toque o próprio navegador desliza; com o mouse, arrastar também troca o modelo.
    var x0 = 0, s0 = 0, ar = false, i0 = 0;
    tr.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType !== "mouse" || ev.button !== 0) return;
      ar = true; x0 = ev.clientX; s0 = tr.scrollLeft; i0 = atualDe(tr);
      tr.classList.add("arrastando"); tr.setPointerCapture(ev.pointerId);
    });
    tr.addEventListener("pointermove", function (ev) { if (ar) tr.scrollLeft = s0 - (ev.clientX - x0); });
    var solta = function (ev) {
      if (!ar) return; ar = false; tr.classList.remove("arrastando");
      var dx = ev.clientX - x0;
      irPara(tr, dx < -40 ? i0 + 1 : dx > 40 ? i0 - 1 : i0);
    };
    tr.addEventListener("pointerup", solta);
    tr.addEventListener("pointercancel", solta);
    tr.addEventListener("dragstart", function (ev) { ev.preventDefault(); });
    // As fotos dos outros modelos carregam quando o palco aparece, para não surgir espaço vazio ao deslizar.
    var carrega = function () { $$("img[loading=lazy]", tr).forEach(function (im) { im.loading = "eager"; }); };
    if ("IntersectionObserver" in window) {
      var obs = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { carrega(); obs.disconnect(); } }, { rootMargin: "300px 0px" });
      obs.observe(tr);
    } else carrega();
    marcar(tr, 0);
  }
  $$("[data-trilho]").forEach(prepararTrilho);
  window.addEventListener("resize", function () { $$("[data-trilho]").forEach(function (tr) { if (tr.clientWidth) tr.scrollLeft = (tr._atual || 0) * tr.clientWidth; }); });

  // Seletor de embalagens e versões (miniaturas e a fila de tamanhos): leva a foto grande ao modelo escolhido.
  function variante(b) {
    var raiz = raizDe(b), tr = trilhoDe(raiz);
    if (!tr) return;
    var f = b.getAttribute("data-var"), i = slidesDe(tr).map(function (s) { return s.getAttribute("data-slide"); }).indexOf(f);
    if (i < 0) return;
    if (b.hasAttribute("data-sobe")) {
      var palco = raiz.querySelector(".pp-palco");
      if (palco) palco.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" });
    }
    irPara(tr, i);
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-linha],[data-modo],[data-var],[data-ir],[data-abrir-busca],.pp-seta") : null;
    if (!t) return;
    if (t.classList.contains("pp-seta")) { var tr = trilhoDe(raizDe(t)); if (tr) irPara(tr, atualDe(tr) + +t.getAttribute("data-passo")); return; }
    var exp = t.closest("[data-exp]");
    if (t.hasAttribute("data-linha")) { if (exp) ativarLinha(exp, t.getAttribute("data-linha")); return; }
    if (t.hasAttribute("data-modo")) { if (exp) modo(exp, t.getAttribute("data-modo")); return; }
    if (t.hasAttribute("data-abrir-busca")) { var bb = document.querySelector(".busca-botao"); if (bb) bb.click(); return; }
    if (t.hasAttribute("data-ir")) { ir(t, t.getAttribute("data-ir")); return; }
    variante(t);
  });

  // Calculadora de diluição: usa a medida do rótulo.
  document.addEventListener("input", function (ev) {
    var campo = ev.target;
    if (!campo.hasAttribute || !campo.hasAttribute("data-calc-l")) return;
    var c = campo.closest("[data-calc]"), saida = c.querySelector("[data-calc-r]");
    var litros = parseFloat(String(campo.value).replace(",", "."));
    if (!(litros > 0) || litros > 200) { saida.textContent = "Informe de 1 a 200 litros."; return; }
    var ml = litros * parseFloat(c.getAttribute("data-ml")) / parseFloat(c.getAttribute("data-l"));
    saida.textContent = (ml >= 1000 ? (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " L" : Math.round(ml) + " ml") + " de " + c.getAttribute("data-nome");
  });

  // Linha indicada no endereço (ex.: /produtos/#roupas).
  function daHash() {
    var h = (location.hash || "").slice(1);
    if (!h || !/^[a-z0-9-]+$/.test(h)) return;
    $$("[data-exp]").forEach(function (exp) {
      if (!exp.querySelector('[data-de="' + h + '"]')) return;
      if (h.indexOf("amb-") === 0) modo(exp, "amb");
      ativarLinha(exp, h);
    });
  }
  window.addEventListener("hashchange", daHash);
  daHash();
  // Prévia de aprovação: o link de uma linha abre a tela do catálogo já nessa linha.
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("[data-linha-ir]") : null;
    if (!a) return;
    var id = a.getAttribute("data-linha-ir");
    setTimeout(function () { var exp = document.querySelector('[data-rota="produtos"] [data-exp]'); if (exp) ativarLinha(exp, id); }, 60);
  });

  // No celular, deixa à vista o produto que está aberto na fila de botões.
  function centrar() {
    $$('.exp.compacto .exp-prod[aria-current="page"]').forEach(function (a) {
      var fila = a.parentNode;
      if (fila.offsetParent && fila.scrollWidth > fila.clientWidth) fila.scrollLeft = Math.max(0, a.offsetLeft - fila.offsetLeft - 24);
    });
  }
  window.addEventListener("dular:tela", centrar);
  centrar();

  // Na prévia de aprovação os PDFs não baixam: o download fica ativo no site publicado.
  if (cfg.previa) $$("a[data-doc]").forEach(function (a) {
    a.removeAttribute("href"); a.removeAttribute("download");
    a.setAttribute("role", "link"); a.setAttribute("aria-disabled", "true");
    a.title = "O download fica ativo no site publicado";
  });
})();
