/* Seja distribuidor: consulta "A DULAR já vende na sua cidade?".
   Mostra quantos pontos de venda a cidade tem, marca a cidade no mapa e leva a cidade para o cadastro. */
(function () {
  "use strict";
  var busca = document.querySelector("[data-rev-busca]");
  if (!busca) return;
  var meu = document.currentScript;
  var base = new URL(((meu && meu.getAttribute("src")) || "/assets/revenda.js").replace(/revenda\.js.*$/, ""), document.baseURI).href;
  var campo = busca.querySelector("input"), lista = document.getElementById("rev-lista");
  var saida = document.querySelector("[data-rev-resultado]"), cta = document.querySelector("[data-rev-cta]");
  var mapa = document.querySelector(".rev-mapa"), alvo = mapa && mapa.querySelector(".rev-alvo");
  var cidades = null, pedido = null, escolhida = null;

  function chave(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function numero(n) { return n.toLocaleString("pt-BR"); }

  function carregar() {
    if (cidades) return Promise.resolve(cidades);
    if (!pedido) pedido = fetch(base + "revenda-cidades.json", { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      cidades = d.c.map(function (c) { return { nome: c[0], uf: c[1], lon: c[2], lat: c[3], ibge: c[4], pontos: c[5], k: chave(c[0]) }; });
      cidades.sort(function (a, b) { return b.pontos - a.pontos || a.nome.localeCompare(b.nome, "pt-BR"); });
      var frag = document.createDocumentFragment();
      cidades.forEach(function (c) { var o = document.createElement("option"); o.value = c.nome + " (" + c.uf + ")"; frag.appendChild(o); });
      lista.appendChild(frag);
      return cidades;
    });
    return pedido;
  }

  function achar(texto) {
    var m = /^(.*?)\s*[(,-]\s*(MG|ES)\s*\)?\s*$/i.exec(texto || ""), uf = m ? m[2].toUpperCase() : "", k = chave(m ? m[1] : texto);
    if (!k) return null;
    var iguais = cidades.filter(function (c) { return c.k === k && (!uf || c.uf === uf); });
    if (iguais.length) return iguais[0];
    var comeco = cidades.filter(function (c) { return c.k.indexOf(k) === 0 && (!uf || c.uf === uf); });
    return comeco.length === 1 || (comeco.length && k.length >= 4) ? comeco[0] : null;
  }

  function marcar(c) {
    if (!mapa || !alvo) return;
    Array.prototype.forEach.call(mapa.querySelectorAll(".rev-bolas circle.ativa"), function (b) { b.classList.remove("ativa"); });
    if (!c) { alvo.setAttribute("hidden", ""); return; }
    var lon0 = +mapa.getAttribute("data-lon0"), lat0 = +mapa.getAttribute("data-lat0"), cos = +mapa.getAttribute("data-cos"), esc = +mapa.getAttribute("data-esc");
    var x = (c.lon - lon0) * cos * esc, y = (lat0 - c.lat) * esc;
    alvo.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
    alvo.removeAttribute("hidden");
    alvo.classList.toggle("sem", !c.pontos);
    var bola = mapa.querySelector('.rev-bolas circle[data-ibge="' + c.ibge + '"]');
    if (bola) bola.classList.add("ativa");
  }

  function mostrar(html, comCta) {
    saida.innerHTML = html; saida.hidden = false;
    cta.hidden = !comCta;
  }

  function consultar() {
    var texto = campo.value;
    if (!chave(texto)) { campo.focus(); return; }
    carregar().then(function () {
      var c = achar(texto);
      escolhida = c;
      marcar(c);
      var nome = document.createElement("b");
      if (!c) {
        nome.textContent = texto.trim();
        mostrar("Não encontramos " + nome.outerHTML + " entre as cidades de Minas Gerais e do Espírito Santo, onde a DULAR atende. Confira o nome ou envie o cadastro: o comercial responde.", true);
        cta.textContent = "Enviar o cadastro";
        return;
      }
      nome.textContent = c.nome + " (" + c.uf + ")";
      if (c.pontos) {
        mostrar('<span class="rev-num">' + numero(c.pontos) + "</span> " + (c.pontos === 1 ? "ponto de venda já vende" : "pontos de venda já vendem") + " DULAR em " + nome.outerHTML + ". O consumidor da cidade já conhece a marca.", true);
      } else {
        mostrar("Ainda não há ponto de venda DULAR em " + nome.outerHTML + ". A sua loja pode ser a primeira da cidade.", true);
      }
      cta.textContent = "Quero revender em " + c.nome;
    }).catch(function () {
      mostrar("A consulta não abriu agora. Envie o cadastro e o representante da sua região confirma o atendimento.", true);
      cta.textContent = "Enviar o cadastro";
    });
  }

  campo.addEventListener("focus", carregar, { once: true });
  campo.addEventListener("change", function () { if (campo.value && cidades && achar(campo.value)) consultar(); });
  busca.addEventListener("submit", function (ev) { ev.preventDefault(); consultar(); });

  // Leva a cidade consultada para o cadastro.
  cta.addEventListener("click", function () {
    if (!escolhida) return;
    var cid = document.getElementById("d-cidade"), uf = document.getElementById("d-uf");
    if (cid && !cid.value) cid.value = escolhida.nome;
    if (uf && !uf.value) uf.value = escolhida.uf;
    setTimeout(function () { var n = document.getElementById("d-nome"); if (n) n.focus({ preventScroll: true }); }, 450);
  });
})();
