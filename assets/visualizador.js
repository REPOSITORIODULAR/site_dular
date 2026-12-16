/* Visualizador de PDF do site DULAR: abre a ficha (FDS ou ficha técnica) numa janela por cima da página,
   sem sair do site. Usa o PDF.js (Mozilla), servido do próprio site e carregado só quando alguém pede para ver. */
(function () {
  "use strict";
  var meu = document.currentScript;
  var base = new URL(((meu && meu.getAttribute("src")) || "/assets/visualizador.js").replace(/visualizador\.js.*$/, ""), document.baseURI).href;
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());
  var previa = !!cfg.previa;

  var botoes = document.querySelectorAll("button[data-ver]");
  if (!botoes.length) return;

  // Na prévia de aprovação os PDFs não ficam disponíveis: o botão aparece, mas só funciona no site publicado.
  if (previa) {
    Array.prototype.forEach.call(botoes, function (b) { b.disabled = true; b.title = "A visualização fica ativa no site publicado"; });
    return;
  }

  var pdfjs = null, carregando = null;
  function biblioteca() {
    if (pdfjs) return Promise.resolve(pdfjs);
    if (!carregando) carregando = import(base + "vendor/pdfjs/pdf.min.mjs").then(function (m) {
      m.GlobalWorkerOptions.workerSrc = base + "vendor/pdfjs/pdf.worker.min.mjs";
      pdfjs = m; return m;
    });
    return carregando;
  }

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }

  // Janela única, montada na primeira vez.
  var janela, titulo, corpo, baixar, fechar, situacao, origem = null, tarefa = null, docAtual = null, observador = null;
  function montar() {
    janela = el("div", "ver-pdf"); janela.hidden = true;
    janela.setAttribute("role", "dialog"); janela.setAttribute("aria-modal", "true"); janela.setAttribute("aria-labelledby", "ver-pdf-titulo");
    var fundo = el("div", "ver-pdf-fundo"); fundo.addEventListener("click", sair);
    var caixa = el("div", "ver-pdf-caixa");
    var topo = el("div", "ver-pdf-topo");
    titulo = el("h2", "ver-pdf-titulo"); titulo.id = "ver-pdf-titulo";
    var acoes = el("div", "ver-pdf-acoes");
    baixar = el("a", "tag baixar", "Baixar PDF"); baixar.setAttribute("download", "");
    fechar = el("button", "ver-pdf-fechar"); fechar.type = "button"; fechar.setAttribute("aria-label", "Fechar a visualização");
    fechar.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    fechar.addEventListener("click", sair);
    acoes.appendChild(baixar); acoes.appendChild(fechar);
    topo.appendChild(titulo); topo.appendChild(acoes);
    situacao = el("p", "ver-pdf-situacao"); situacao.setAttribute("role", "status");
    corpo = el("div", "ver-pdf-corpo"); corpo.tabIndex = 0; corpo.setAttribute("aria-label", "Páginas do documento");
    caixa.appendChild(topo); caixa.appendChild(situacao); caixa.appendChild(corpo);
    janela.appendChild(fundo); janela.appendChild(caixa);
    document.body.appendChild(janela);
    janela.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") { ev.preventDefault(); sair(); return; }
      if (ev.key !== "Tab") return;
      var foco = [baixar, fechar, corpo].filter(function (n) { return n && !n.hidden; });
      var i = foco.indexOf(document.activeElement);
      if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); foco[foco.length - 1].focus(); }
      else if (!ev.shiftKey && i === foco.length - 1) { ev.preventDefault(); foco[0].focus(); }
    });
  }

  function sair() {
    if (!janela || janela.hidden) return;
    janela.hidden = true; document.documentElement.classList.remove("ver-pdf-aberto");
    if (observador) { observador.disconnect(); observador = null; }
    if (tarefa) { try { tarefa.destroy(); } catch (e) {} tarefa = null; }
    docAtual = null; corpo.textContent = "";
    if (origem && origem.focus) origem.focus();
  }

  function abrir(botao) {
    if (!janela) montar();
    origem = botao;
    var url = botao.getAttribute("data-ver"), nome = botao.getAttribute("data-titulo") || "Documento";
    titulo.textContent = nome;
    baixar.href = url;
    corpo.textContent = ""; situacao.hidden = false; situacao.textContent = "Abrindo o documento…";
    janela.hidden = false; document.documentElement.classList.add("ver-pdf-aberto");
    fechar.focus();
    biblioteca().then(function (m) {
      tarefa = m.getDocument({ url: url, isEvalSupported: false, standardFontDataUrl: base + "vendor/pdfjs/standard_fonts/", disableAutoFetch: false });
      return tarefa.promise;
    }).then(function (doc) {
      if (janela.hidden) return;
      docAtual = doc;
      situacao.textContent = doc.numPages === 1 ? "1 página" : doc.numPages + " páginas";
      paginas(doc);
    }).catch(function () {
      if (janela.hidden) return;
      situacao.textContent = "Não foi possível mostrar o documento aqui. Use o botão Baixar PDF.";
    });
  }

  // Cada página vira uma imagem do tamanho da janela; só desenha quando chega perto da tela.
  function paginas(doc) {
    var largura = Math.max(280, Math.min(corpo.clientWidth - 24, 900));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var vagas = [];
    for (var n = 1; n <= doc.numPages; n++) {
      var vaga = el("div", "ver-pdf-pagina");
      vaga.setAttribute("data-n", n);
      vaga.style.width = largura + "px"; vaga.style.aspectRatio = "1 / 1.414";
      corpo.appendChild(vaga); vagas.push(vaga);
    }
    function desenhar(vaga) {
      if (vaga.getAttribute("data-feita")) return;
      vaga.setAttribute("data-feita", "1");
      var n = +vaga.getAttribute("data-n");
      doc.getPage(n).then(function (pg) {
        if (docAtual !== doc) return;
        var v1 = pg.getViewport({ scale: 1 }), escala = largura / v1.width, vp = pg.getViewport({ scale: escala * dpr });
        var tela = document.createElement("canvas");
        tela.width = Math.floor(vp.width); tela.height = Math.floor(vp.height);
        tela.setAttribute("role", "img"); tela.setAttribute("aria-label", "Página " + n + " de " + doc.numPages);
        vaga.style.aspectRatio = ""; vaga.textContent = ""; vaga.appendChild(tela);
        return pg.render({ canvasContext: tela.getContext("2d"), viewport: vp }).promise;
      }).catch(function () { vaga.style.aspectRatio = ""; vaga.textContent = "Esta página não abriu. Use o botão Baixar PDF."; });
    }
    if ("IntersectionObserver" in window) {
      observador = new IntersectionObserver(function (itens) {
        itens.forEach(function (it) { if (it.isIntersecting) desenhar(it.target); });
      }, { root: corpo, rootMargin: "600px 0px" });
      vagas.forEach(function (v) { observador.observe(v); });
    } else vagas.forEach(desenhar);
  }

  Array.prototype.forEach.call(botoes, function (b) {
    b.addEventListener("click", function () { abrir(b); });
  });
})();
