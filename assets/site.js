// Comportamentos do site DULAR: seletor de perfil, filtros, formulários e aviso de cookies.
(function () {
  "use strict";
  var cfg = window.DULAR || {};

  // Seletor "Para o seu negócio / Para sua casa" na capa.
  document.querySelectorAll("[data-perfil]").forEach(function (botao) {
    botao.addEventListener("click", function () {
      document.querySelectorAll("[data-perfil]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === botao));
      });
      document.querySelectorAll("[data-painel]").forEach(function (p) {
        p.hidden = p.getAttribute("data-painel") !== botao.getAttribute("data-perfil");
      });
    });
  });

  // Filtro e busca do catálogo.
  var grade = document.getElementById("grade-produtos");
  if (grade) {
    var filtro = "Todos";
    var amb = "";
    var busca = document.getElementById("busca-produto");
    var vazio = document.getElementById("sem-produto");
    var aplicar = function () {
      var termo = (busca.value || "").trim().toLowerCase();
      var visiveis = 0;
      grade.querySelectorAll(".card").forEach(function (c) {
        var ok = (filtro === "Todos" || c.getAttribute("data-cat") === filtro) &&
          (!amb || (" " + (c.getAttribute("data-amb") || "") + " ").indexOf(" " + amb + " ") !== -1) &&
          (!termo || c.getAttribute("data-busca").indexOf(termo) !== -1);
        c.hidden = !ok;
        if (ok) visiveis++;
      });
      vazio.hidden = visiveis > 0;
    };
    document.querySelectorAll("[data-filtro]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        filtro = chip.getAttribute("data-filtro");
        document.querySelectorAll("[data-filtro]").forEach(function (c) {
          c.setAttribute("aria-pressed", String(c === chip));
        });
        aplicar();
      });
    });
    document.querySelectorAll(".filtros-amb [data-amb]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var v = chip.getAttribute("data-amb");
        amb = amb === v ? "" : v;
        document.querySelectorAll(".filtros-amb [data-amb]").forEach(function (c) {
          c.setAttribute("aria-pressed", String(c.getAttribute("data-amb") === amb));
        });
        aplicar();
      });
    });
    busca.addEventListener("input", aplicar);
  }

  // Busca da biblioteca técnica.
  var buscaDoc = document.getElementById("busca-doc");
  if (buscaDoc) {
    buscaDoc.addEventListener("input", function () {
      var termo = buscaDoc.value.trim().toLowerCase();
      document.querySelectorAll("#linhas-doc tr").forEach(function (tr) {
        tr.hidden = Boolean(termo) && tr.getAttribute("data-busca").indexOf(termo) === -1;
      });
    });
  }

  // Campos de SAC (produto, lote e validade) só aparecem quando o motivo é SAC.
  var motivo = document.getElementById("c-motivo");
  var camposSac = document.getElementById("campos-sac");
  if (motivo && camposSac) {
    var alternar = function () { camposSac.hidden = motivo.value !== "SAC"; };
    motivo.addEventListener("change", alternar);
    alternar();
  }

  // Envio dos formulários para o Supabase. O banco só aceita inserção, nunca leitura.
  // Nome, e-mail, telefone e cidade são obrigatórios em todos; o Trabalhe Conosco leva o currículo em arquivo ou link.
  var TIPOS = { pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  document.querySelectorAll("form[data-tabela]").forEach(function (form) {
    var status = form.querySelector(".status");
    var botao = form.querySelector('button[type="submit"]');
    var tabela = form.getAttribute("data-tabela");
    var comCurriculo = form.hasAttribute("data-curriculo");
    var aberto = Date.now();
    var erro = function (texto, campo) {
      status.classList.add("erro");
      status.textContent = texto;
      if (campo) { campo.setAttribute("aria-invalid", "true"); campo.focus(); }
    };
    form.addEventListener("input", function (ev) { if (ev.target.removeAttribute) ev.target.removeAttribute("aria-invalid"); });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      status.classList.remove("erro");
      if (!form.checkValidity()) {
        var invalido = form.querySelector(":invalid");
        var nomeCampo = invalido && invalido.id ? form.querySelector('label[for="' + invalido.id + '"]') : null;
        erro(invalido && invalido.name === "consentimento" ? "Marque a concordância com a política de privacidade para enviar."
          : "Confira o campo " + (nomeCampo ? '"' + nomeCampo.textContent.replace(" (opcional)", "") + '"' : "em destaque") + ". Nome, e-mail, telefone e cidade são obrigatórios.", invalido);
        return;
      }
      var tel = form.querySelector('input[type="tel"]');
      if (tel && tel.value.replace(/\D/g, "").length < 10) { erro("Informe o telefone com o DDD.", tel); return; }
      var dados = {}, arquivo = null;
      new FormData(form).forEach(function (valor, nome) {
        if (typeof valor !== "string") { if (valor && valor.size) arquivo = valor; return; }
        var v = valor.trim();
        if (v) dados[nome] = v;
      });
      var ext = arquivo ? (arquivo.name.split(".").pop() || "").toLowerCase() : "";
      if (comCurriculo) {
        if (!arquivo && !dados.curriculo_link) { erro("Envie o currículo em arquivo ou cole o link do Google Drive.", form.querySelector('[name="arquivo"]')); return; }
        if (arquivo && !TIPOS[ext]) { erro("O currículo precisa ser um arquivo PDF, DOC ou DOCX.", form.querySelector('[name="arquivo"]')); return; }
        if (arquivo && arquivo.size > 5 * 1024 * 1024) { erro("O arquivo passa de 5 MB. Envie um arquivo menor ou cole o link.", form.querySelector('[name="arquivo"]')); return; }
        if (dados.curriculo_link && !/^https?:\/\/\S+$/i.test(dados.curriculo_link)) { erro("O link do currículo precisa começar com https://", form.querySelector('[name="curriculo_link"]')); return; }
      }
      // Campo-isca: pessoas não o veem; robôs costumam preenchê-lo.
      if (dados.site || Date.now() - aberto < 3000) {
        status.textContent = "Mensagem enviada. Obrigado pelo contato.";
        form.reset();
        return;
      }
      delete dados.site;
      dados.consentimento = true;
      // Página de distribuidores: guarda de qual campanha veio o cadastro (só os parâmetros utm_ do endereço).
      if (form.hasAttribute("data-origem")) {
        var partes = [];
        try {
          var q = new URLSearchParams(location.search);
          ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) {
            var v = (q.get(k) || "").replace(/[^A-Za-z0-9_.\-]/g, "").slice(0, 60);
            if (v) partes.push(k.slice(4) + "=" + v);
          });
        } catch (e) {}
        if (partes.length) dados.origem = partes.join(" ");
      }
      if (tabela === "contatos" && dados.motivo !== "SAC") {
        delete dados.produto; delete dados.lote; delete dados.validade;
      }
      if (cfg.previa) {
        status.textContent = "Prévia do site: aqui o envio está desligado. No site publicado, " + (comCurriculo ? "o cadastro e o currículo chegam" : "a mensagem chega") + " à equipe da DULAR.";
        return;
      }
      botao.disabled = true;
      status.textContent = arquivo ? "Enviando o currículo..." : "Enviando...";
      var antes = Promise.resolve();
      if (comCurriculo && arquivo) {
        var id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
        var caminho = "site/" + new Date().toISOString().slice(0, 7) + "/" + id + "." + ext;
        antes = fetch(cfg.url + "/storage/v1/object/curriculos/" + caminho, {
          method: "POST",
          headers: { apikey: cfg.chave, "Content-Type": TIPOS[ext], "x-upsert": "false" },
          body: arquivo
        }).then(function (r) {
          if (!r.ok) throw new Error("arquivo " + r.status);
          dados.curriculo_arquivo = caminho;
        });
      }
      antes.then(function () {
        return fetch(cfg.url + "/rest/v1/" + tabela, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: cfg.chave, Prefer: "return=minimal" },
          body: JSON.stringify(dados)
        });
      }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        status.textContent = comCurriculo ? "Cadastro enviado. Quando surgir uma vaga com o seu perfil, a DULAR entra em contato." : "Mensagem enviada. O time da DULAR retorna pelo contato informado.";
        form.reset();
        if (camposSac) camposSac.hidden = true;
        // Sinal para medição de conversões (só tem efeito se houver ferramenta de análise ligada com consentimento).
        try { (window.dataLayer = window.dataLayer || []).push({ event: "formulario_enviado", formulario: tabela }); } catch (e) {}
      }).catch(function () {
        erro("Não foi possível enviar agora. Tente de novo em instantes ou ligue para (31) 3627-8199.");
      }).then(function () { botao.disabled = false; });
    });
  });

  // Botões "Falar com o comercial" chegam ao contato com o motivo já escolhido.
  var comercial = function () {
    if (location.hash !== "#comercial") return;
    var m = document.getElementById("c-motivo");
    if (m && !m.value) { m.value = "Mercado ou varejo"; m.dispatchEvent(new Event("change", { bubbles: true })); }
  };
  window.addEventListener("hashchange", comercial);
  comercial();

  // Página de distribuidores no celular: o botão fixo some quando o cadastro está na tela.
  var fixo = document.querySelector("[data-lp-fixo]"), cadastro = document.getElementById("cadastro");
  if (fixo && cadastro && "IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { fixo.classList.toggle("some", es[0].isIntersecting); }, { threshold: 0 }).observe(cadastro);
  }

  // Blocos que só aparecem na prévia de aprovação (ex.: vaga do vídeo).
  if (cfg.previa) document.querySelectorAll("[data-so-previa]").forEach(function (el) { el.hidden = false; });

  // Menu no celular.
  var botaoMenu = document.querySelector(".menu-botao");
  var menu = document.getElementById("menu");
  if (botaoMenu && menu) {
    botaoMenu.addEventListener("click", function () {
      var aberto = menu.classList.toggle("aberto");
      botaoMenu.setAttribute("aria-expanded", String(aberto));
    });
    menu.addEventListener("click", function (ev) {
      if (ev.target.tagName === "A") { menu.classList.remove("aberto"); botaoMenu.setAttribute("aria-expanded", "false"); }
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && menu.classList.contains("aberto")) { menu.classList.remove("aberto"); botaoMenu.setAttribute("aria-expanded", "false"); botaoMenu.focus(); }
    });
  }

  // Parallax: cada elemento com data-px se desloca conforme a posição da sua seção na tela.
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var camadas = [].slice.call(document.querySelectorAll("[data-px]"));
  if (camadas.length && !calmo) {
    var pendente = false;
    var mover = function () {
      pendente = false;
      var vh = window.innerHeight;
      var fator = window.innerWidth < 700 ? 0.5 : 1;
      camadas.forEach(function (el) {
        var r = (el.closest("section") || el).getBoundingClientRect();
        if (!r.height || r.bottom < -300 || r.top > vh + 300) return;
        var d = r.top + r.height / 2 - vh / 2;
        el.style.transform = "translate3d(0," + (d * parseFloat(el.getAttribute("data-px")) * fator).toFixed(1) + "px,0)";
      });
    };
    var pedir = function () { if (!pendente) { pendente = true; requestAnimationFrame(mover); } };
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    window.addEventListener("dular:tela", pedir);
    pedir();
  }

  // Zoom ao rolar: a imagem cresce e sobe conforme o bloco entra na tela.
  var zooms = [].slice.call(document.querySelectorAll("[data-zoom]"));
  if (zooms.length && !calmo) {
    var zPend = false;
    var zoom = function () {
      zPend = false;
      var vh = window.innerHeight;
      zooms.forEach(function (el) {
        var r = el.parentNode.getBoundingClientRect();
        if (!r.height || r.bottom < -200 || r.top > vh + 200) return;
        var p = Math.max(0, Math.min(1, (vh - el.getBoundingClientRect().top + 40) / (vh * 0.85)));
        el.style.setProperty("--z", (0.8 + 0.2 * p).toFixed(3));
        el.style.setProperty("--y", ((1 - p) * 50).toFixed(1) + "px");
      });
    };
    var zPedir = function () { if (!zPend) { zPend = true; requestAnimationFrame(zoom); } };
    window.addEventListener("scroll", zPedir, { passive: true });
    window.addEventListener("resize", zPedir);
    window.addEventListener("dular:tela", zPedir);
    zPedir();
  }

  // Trilho de destaques: botões e setas do teclado.
  var trilho = document.getElementById("trilho");
  if (trilho) {
    var passo = function (d) { var c = trilho.querySelector(".d-card"); trilho.scrollBy({ left: d * (c.offsetWidth + 16), behavior: calmo ? "auto" : "smooth" }); };
    document.querySelectorAll("[data-trilho]").forEach(function (b) { b.addEventListener("click", function () { passo(parseInt(b.getAttribute("data-trilho"), 10)); }); });
    trilho.addEventListener("keydown", function (ev) { if (ev.key === "ArrowRight") { passo(1); ev.preventDefault(); } if (ev.key === "ArrowLeft") { passo(-1); ev.preventDefault(); } });
  }

  // Entrada suave das seções ao rolar.
  var entradas = [].slice.call(document.querySelectorAll("[data-rev]"));
  if (entradas.length) {
    if (calmo || !("IntersectionObserver" in window)) entradas.forEach(function (el) { el.classList.add("visto"); });
    else {
      var olho = new IntersectionObserver(function (itens) {
        itens.forEach(function (i) { if (i.isIntersecting) { i.target.classList.add("visto"); olho.unobserve(i.target); } });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
      entradas.forEach(function (el, n) { el.style.transitionDelay = (n % 4) * 70 + "ms"; olho.observe(el); });
    }
  }

  // Aviso de cookies. A medição (Analytics, Pixel) só deve ser carregada quando a escolha for "todos".
  var aviso = document.getElementById("cookies");
  if (aviso) {
    var escolha = null;
    try { escolha = localStorage.getItem("dular-cookies"); } catch (e) {}
    if (!escolha) aviso.hidden = false;
    aviso.querySelectorAll("[data-cookie]").forEach(function (b) {
      b.addEventListener("click", function () {
        try { localStorage.setItem("dular-cookies", b.getAttribute("data-cookie")); } catch (e) {}
        aviso.hidden = true;
      });
    });
  }
})();
