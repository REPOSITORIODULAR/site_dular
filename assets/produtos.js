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
  // Troca a foto em destaque pela embalagem ou versão escolhida.
  function variante(b) {
    var raiz = raizDe(b), foto = raiz.querySelector("img[data-foto]");
    if (!foto) return;
    var f = b.getAttribute("data-var"), mini = raiz.querySelector('.pp-mini[data-var="' + f + '"]');
    $$(".pp-mini", raiz).forEach(function (m) { m.setAttribute("aria-pressed", String(m === mini)); });
    var base = foto.getAttribute("src").replace(/[^\/]+\.webp$/, "");
    var titulo = raiz.querySelector(".pp-capa h1"), leg = raiz.querySelector("[data-legenda]");
    var aplicar = function () {
      foto.src = base + f + ".webp";
      if (mini) {
        var rot = mini.getAttribute("data-rot") || "";
        foto.width = parseInt(mini.getAttribute("data-w"), 10); foto.height = parseInt(mini.getAttribute("data-h"), 10);
        foto.alt = (titulo ? titulo.textContent : "Produto") + " DULAR" + (rot ? ", " + rot : "");
        if (leg) leg.textContent = rot;
      }
      foto.classList.remove("trocando");
    };
    if (calmo) aplicar(); else { foto.classList.add("trocando"); setTimeout(aplicar, 190); }
    if (mini && mini.parentNode.scrollTo) mini.parentNode.scrollTo({ left: mini.offsetLeft - 40, behavior: calmo ? "auto" : "smooth" });
    if (b.hasAttribute("data-sobe")) {
      var palco = raiz.querySelector(".pp-palco");
      if (palco) palco.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" });
    }
  }

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest ? ev.target.closest("[data-linha],[data-modo],[data-var],[data-ir],[data-abrir-busca]") : null;
    if (!t) return;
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
