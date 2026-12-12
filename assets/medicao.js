// Medição de visitas e conversões da DULAR: Google Analytics 4, Google Ads e pixel da Meta.
// Este arquivo só entra no site quando o build recebe os IDs (ver build.mjs, MEDICAO) e só carrega as ferramentas
// depois de a pessoa tocar em "Aceitar todos" no aviso de cookies. "Só os essenciais" ou nenhuma escolha: nada carrega.
// Nenhum dado digitado nos formulários sai daqui: só o nome do evento, a página, o perfil do negócio e o motivo do contato.
(function () {
  "use strict";
  var cfg;
  try { cfg = JSON.parse(document.getElementById("dular-cfg").textContent).medicao; } catch (e) { return; }
  if (!cfg || !(cfg.ga4 || cfg.ads || cfg.pixel)) return;

  var ligada = false;
  var google = Boolean(cfg.ga4 || cfg.ads);
  var COMERCIAL = { "Mercado ou varejo": 1, "Distribuidor ou licitação": 1 };

  function aceitou() {
    try { return localStorage.getItem("dular-cookies") === "todos"; } catch (e) { return false; }
  }

  function carregar(src) {
    var s = document.createElement("script");
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }

  function gtag() { window.dataLayer.push(arguments); }

  function fbq() { if (window.fbq) window.fbq.apply(window, arguments); }

  // Evento do GA4 e, quando houver rótulo, a conversão correspondente do Google Ads.
  function google_evento(nome, params, rotulo) {
    if (!google) return;
    if (cfg.ga4) gtag("event", nome, Object.assign({ send_to: cfg.ga4 }, params || {}));
    if (cfg.ads && rotulo) gtag("event", "conversion", { send_to: cfg.ads + "/" + rotulo });
  }

  function ligar() {
    if (ligada || !aceitou()) return;
    ligada = true;
    if (google) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = gtag;
      gtag("consent", "default", { ad_storage: "granted", analytics_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
      gtag("js", new Date());
      if (cfg.ga4) gtag("config", cfg.ga4, { allow_google_signals: false, allow_ad_personalization_signals: false });
      if (cfg.ads) gtag("config", cfg.ads);
      carregar("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.ga4 || cfg.ads));
    }
    if (cfg.pixel) {
      // Fila do pixel montada aqui, sem script embutido na página: o fbevents.js processa o que estiver na fila.
      var f = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
      if (!window._fbq) window._fbq = f;
      f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
      window.fbq = f;
      carregar("https://connect.facebook.net/en_US/fbevents.js");
      fbq("init", cfg.pixel);
      fbq("track", "PageView");
    }
    var produto = location.pathname.match(/^\/produtos\/([a-z0-9-]+)\/$/);
    if (produto) {
      var h1 = document.querySelector("h1");
      var nome = h1 ? h1.textContent.trim().slice(0, 100) : produto[1];
      google_evento("view_item", { items: [{ item_id: produto[1], item_name: nome }] });
      fbq("track", "ViewContent", { content_name: nome, content_ids: [produto[1]], content_type: "product" });
    }
  }

  // Cadastro de distribuidor, contato e currículo enviados com sucesso (sinal do assets/site.js).
  document.addEventListener("dular:formulario", function (e) {
    if (!ligada) return;
    var d = e.detail || {};
    if (d.formulario === "parceiros_leads") {
      google_evento("generate_lead", { lead_source: "site_distribuidor", tipo_negocio: d.perfil || "" }, cfg.adsCadastro);
      fbq("track", "Lead", { content_name: "cadastro_distribuidor" });
    } else if (d.formulario === "contatos") {
      google_evento("contato_enviado", { motivo: d.motivo || "" }, COMERCIAL[d.motivo] ? cfg.adsContato : "");
    } else if (d.formulario === "candidaturas") {
      google_evento("candidatura_enviada", {});
    }
  });

  // Cliques no WhatsApp e no telefone, em qualquer link da página.
  document.addEventListener("click", function (e) {
    if (!ligada) return;
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    var pagina = location.pathname;
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) {
      google_evento("clique_whatsapp", { pagina: pagina }, cfg.adsWhats);
      fbq("track", "Contact", { content_name: "whatsapp" });
    } else if (/^tel:/.test(href)) {
      google_evento("clique_telefone", { pagina: pagina });
    }
  }, true);

  document.addEventListener("dular:cookies", ligar);
  ligar();
})();
