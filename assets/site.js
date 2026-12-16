// Comportamentos do site DULAR: seletor de perfil, filtros, formulários e aviso de cookies.
(function () {
  "use strict";
  // Configuração do site: bloco JSON no fim da página (não é script executável).
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());

  // Links de convite e de nova senha do portal: se o e-mail trouxer a pessoa para outra página do site,
  // o código de acesso segue direto para o portal e não fica no histórico desta página.
  if (!cfg.previa && /(^#|&)(access_token|token_hash|error_code)=/.test(location.hash)) { location.replace("/representante/" + location.hash); return; }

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
      var termo = buscaDoc.value.trim().toLowerCase(), achados = 0;
      document.querySelectorAll("#linhas-doc tr").forEach(function (tr) {
        tr.hidden = Boolean(termo) && tr.getAttribute("data-busca").indexOf(termo) === -1;
        if (!tr.hidden) achados++;
      });
      var vazio = document.getElementById("doc-vazio");
      if (vazio) vazio.textContent = achados ? "" : "Nenhum documento encontrado. Tente o nome do produto ou o código da FDS.";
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
    // Erro de cada campo fica logo abaixo dele e é lido junto com o campo (aria-describedby).
    var marcar = function (c, msg) {
      var id = "erro-" + (c.id || c.name), p = document.getElementById(id);
      if (!p) {
        p = document.createElement("p"); p.className = "erro-campo"; p.id = id;
        var grupo = c.closest(".opcoes");
        var depois = grupo || (c.type === "checkbox" ? c.closest("label") || c : c);
        depois.insertAdjacentElement("afterend", p);
      }
      p.textContent = msg;
      c.setAttribute("aria-invalid", "true");
      c.setAttribute("aria-describedby", id);
    };
    var desmarcar = function (c) {
      if (!c.getAttribute || !c.getAttribute("aria-invalid")) return;
      var p = document.getElementById(c.getAttribute("aria-describedby") || "");
      if (p && p.classList.contains("erro-campo")) p.remove();
      c.removeAttribute("aria-invalid"); c.removeAttribute("aria-describedby");
    };
    var erro = function (texto, campo) {
      status.classList.add("erro");
      status.textContent = texto;
      if (campo) { marcar(campo, texto); campo.focus(); }
    };
    // Num grupo de caixas, o aviso fica na primeira caixa: marcar qualquer uma tira o aviso.
    var alvo = function (c) { var g = c.closest && c.closest(".opcoes"); return g ? g.querySelector("input") : c; };
    form.addEventListener("input", function (ev) { desmarcar(alvo(ev.target)); });
    form.addEventListener("change", function (ev) { desmarcar(alvo(ev.target)); });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      status.classList.remove("erro");
      form.querySelectorAll("[aria-invalid]").forEach(desmarcar);
      var problemas = [];
      form.querySelectorAll("input, select, textarea").forEach(function (c) {
        if (!c.name || c.type === "hidden" || c.closest(".pote") || c.disabled || c.closest("[hidden]")) return;
        var msg = "";
        if (c.validity.valueMissing) msg = c.type === "checkbox" ? "Marque a concordância com a política de privacidade para enviar." : "Preencha este campo.";
        else if (c.type === "email" && c.validity.typeMismatch) msg = "Use um e-mail completo, como nome@empresa.com.br.";
        else if (c.type === "tel" && c.value && c.value.replace(/\D/g, "").length < 10) msg = "Informe o telefone com o DDD.";
        else if (!c.validity.valid) msg = "Confira este campo.";
        if (msg) { marcar(c, msg); problemas.push(c); }
      });
      form.querySelectorAll("[data-pelo-menos-um]").forEach(function (g) {
        if (g.closest("[hidden]") || g.querySelector("input:checked")) return;
        var primeira = g.querySelector("input");
        if (primeira) { marcar(primeira, "Marque pelo menos uma opção."); problemas.push(primeira); }
      });
      if (problemas.length) {
        status.classList.add("erro");
        status.textContent = problemas.length === 1 ? "Confira o campo destacado." : "Confira os " + problemas.length + " campos destacados.";
        problemas[0].focus();
        return;
      }
      var dados = {}, arquivo = null;
      new FormData(form).forEach(function (valor, nome) {
        if (typeof valor !== "string") { if (valor && valor.size) arquivo = valor; return; }
        var v = valor.trim();
        if (v) dados[nome] = dados[nome] ? dados[nome] + ", " + v : v;          // caixas com o mesmo nome viram "A, B"
      });
      var ext = arquivo ? (arquivo.name.split(".").pop() || "").toLowerCase() : "";
      if (comCurriculo) {
        if (!arquivo && !dados.curriculo_link) { erro("Envie o currículo em arquivo ou cole o link do Google Drive.", form.querySelector('[name="arquivo"]')); return; }
        if (arquivo && !Object.prototype.hasOwnProperty.call(TIPOS, ext)) { erro("O currículo precisa ser um arquivo PDF, DOC ou DOCX.", form.querySelector('[name="arquivo"]')); return; }
        if (arquivo && arquivo.size > 5 * 1024 * 1024) { erro("O arquivo passa de 5 MB. Envie um arquivo menor ou cole o link.", form.querySelector('[name="arquivo"]')); return; }
        if (dados.curriculo_link && !/^https:\/\/\S+$/i.test(dados.curriculo_link)) { erro("O link do currículo precisa começar com https://", form.querySelector('[name="curriculo_link"]')); return; }
      }
      // Campo-isca (pessoas não o veem) ou envio rápido demais para ser de uma pessoa:
      // nada é gravado e o site pede um novo envio, sem fingir sucesso. O segundo envio de uma pessoa passa.
      if (dados.dular_x || Date.now() - aberto < 2500) {
        var isca = form.querySelector('[name="dular_x"]');
        if (isca) isca.value = "";
        aberto = Date.now() - 2500;
        erro("Confira os dados e toque em enviar de novo.");
        return;
      }
      delete dados.dular_x;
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
      var perfilEnviado = dados.perfil || "", motivoEnviado = dados.motivo || "";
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
        // Sinal para a medição de conversões (assets/medicao.js), que só age com as ferramentas ligadas e o consentimento dado.
        // Vai só o tipo do formulário e, quando há, o perfil do negócio e o motivo do contato: nenhum dado pessoal.
        try { document.dispatchEvent(new CustomEvent("dular:formulario", { detail: { formulario: tabela, perfil: perfilEnviado, motivo: motivoEnviado } })); } catch (e) {}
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

  // Destaque dos amaciantes na home: arrastar, setas, teclado ou os botões de nome trocam o modelo.
  var dc = document.querySelector("[data-modelos]");
  if (dc) {
    var dcTr = dc.querySelector(".dc-trilho"), dcSl = [].slice.call(dcTr.children);
    var dcBt = [].slice.call(document.querySelectorAll("[data-modelo]")), dcEst = [].slice.call(document.querySelectorAll("[data-estado]"));
    var dcNome = dc.querySelector(".dc-nome"), dcAnt = dc.querySelector('[data-passo="-1"]'), dcProx = dc.querySelector('[data-passo="1"]');
    var dcAtual = -1, dcPend = false;
    var dcMarca = function (i) {
      if (i === dcAtual) return;
      dcAtual = i;
      dcBt.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-modelo") === i)); });
      var s = dcSl[i]; dcNome.textContent = s.getAttribute("data-nome");
      dcEst.forEach(function (x) { x.hidden = x.getAttribute("data-estado") !== s.getAttribute("data-grupo"); });
      dcAnt.disabled = i === 0; dcProx.disabled = i === dcSl.length - 1;
    };
    var dcVai = function (i) {
      i = Math.max(0, Math.min(dcSl.length - 1, i));
      dcTr.scrollTo({ left: i * dcTr.clientWidth, behavior: calmo ? "auto" : "smooth" });
      dcMarca(i);
    };
    dcTr.addEventListener("scroll", function () {
      if (dcPend) return; dcPend = true;
      requestAnimationFrame(function () { dcPend = false; if (!dcTr.classList.contains("arrastando")) dcMarca(Math.round(dcTr.scrollLeft / Math.max(1, dcTr.clientWidth))); });
    }, { passive: true });
    dcBt.forEach(function (b) { b.addEventListener("click", function () { dcVai(+b.getAttribute("data-modelo")); }); });
    [dcAnt, dcProx].forEach(function (b) { b.addEventListener("click", function () { dcVai(dcAtual + +b.getAttribute("data-passo")); }); });
    dcTr.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowRight") { dcVai(dcAtual + 1); ev.preventDefault(); }
      if (ev.key === "ArrowLeft") { dcVai(dcAtual - 1); ev.preventDefault(); }
    });
    // Com o mouse, arrastar também troca o modelo (no toque, o próprio navegador desliza).
    var dcX = 0, dcS = 0, dcArr = false;
    dcTr.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType !== "mouse" || ev.button !== 0) return;
      dcArr = true; dcX = ev.clientX; dcS = dcTr.scrollLeft;
      dcTr.classList.add("arrastando"); dcTr.setPointerCapture(ev.pointerId);
    });
    dcTr.addEventListener("pointermove", function (ev) { if (dcArr) dcTr.scrollLeft = dcS - (ev.clientX - dcX); });
    var dcSolta = function (ev) {
      if (!dcArr) return; dcArr = false; dcTr.classList.remove("arrastando");
      var dx = ev.clientX - dcX;
      dcVai(dx < -40 ? dcAtual + 1 : dx > 40 ? dcAtual - 1 : dcAtual);
    };
    dcTr.addEventListener("pointerup", dcSolta);
    dcTr.addEventListener("pointercancel", dcSolta);
    window.addEventListener("resize", function () { dcTr.scrollLeft = dcAtual * dcTr.clientWidth; });
    // As fotos dos outros modelos ficam fora da tela, de lado: carregam assim que o destaque aparece, para não surgir
    // espaço vazio ao arrastar.
    var dcCarrega = function () { dcSl.forEach(function (s) { var im = s.querySelector("img"); if (im && im.loading === "lazy") im.loading = "eager"; }); };
    if ("IntersectionObserver" in window) {
      var dcObs = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { dcCarrega(); dcObs.disconnect(); } }, { rootMargin: "600px 0px" });
      dcObs.observe(dc);
    } else dcCarrega();
    dcMarca(0);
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

  // O botão flutuante do WhatsApp sai da frente quando o rodapé aparece (o rodapé já traz o WhatsApp e os telefones).
  var zap = document.querySelector(".zap"), rodape = document.querySelector("footer.rodape");
  if (zap && rodape && "IntersectionObserver" in window) {
    new IntersectionObserver(function (v) { zap.classList.toggle("no-rodape", v[0].isIntersecting); }, { rootMargin: "0px 0px -60px 0px" }).observe(rodape);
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
        try { document.dispatchEvent(new CustomEvent("dular:cookies", { detail: b.getAttribute("data-cookie") })); } catch (e) {}
      });
    });
  }
  // Links para fora do site (WhatsApp, Google Maps, redes, créditos do mapa) abrem em outra aba e o site continua aberto.
  function paraFora(a) {
    if (!a || !a.href || a.hasAttribute("download")) return;
    var u; try { u = new URL(a.href, location.href); } catch (e) { return; }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.host === location.host) return;
    a.target = "_blank";
    var rel = (a.getAttribute("rel") || "").split(/\s+/).filter(Boolean);
    ["noopener", "noreferrer"].forEach(function (r) { if (rel.indexOf(r) < 0) rel.push(r); });
    a.setAttribute("rel", rel.join(" "));
  }
  ["click", "auxclick", "keydown"].forEach(function (tipo) {
    document.addEventListener(tipo, function (ev) {
      if (tipo === "keydown" && ev.key !== "Enter") return;
      var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      paraFora(a);
    }, true);
  });
})();
