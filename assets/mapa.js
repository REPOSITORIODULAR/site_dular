// Onde encontrar: mapa do Brasil com os estados, as cidades com DULAR e a busca por CEP.
(function () {
  "use strict";
  var cv = document.querySelector("canvas[data-brasil]");
  if (!cv || !cv.getContext) return;
  var cfg = window.DULAR || (window.DULAR = (function () { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })());
  var ctx = cv.getContext("2d");
  var calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var meu = document.querySelector('script[src*="mapa.js"]');
  var base = meu ? meu.getAttribute("src").replace(/mapa\.js.*$/, "") : "/assets/";
  var GEO = "https://cdnjs.cloudflare.com/ajax/libs/datamaps/0.5.9/datamaps.bra.min.js";

  // Projeção plana simples: a longitude é corrigida pela latitude média do Brasil.
  var K = Math.cos(15 * Math.PI / 180);
  function X(lon) { return lon * K; }
  function Y(lat) { return -lat; }
  var VISTAS = { br: [-74.3, -34.2, -34.4, 5.7], mg: [-51.6, -23.4, -39.4, -13.8] };   // oeste, sul, leste, norte
  var vista = VISTAS.br.slice(), de = null, para = null, t0 = 0, DUR = 900;
  var W = 0, H = 0, D = 1, dados = cfg.cidades || null, estados = null, atendidos = {}, pontos = [];
  var marca = null, perto = null, quadro = 0, semGeo = false, pertoVisto = null, pertoDesde = 0;
  var FABRICA = [-44.09, -19.77];
  var NOMES = { AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins" };
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
  var UF_DE = {}; Object.keys(NOMES).forEach(function (u) { UF_DE[norm(NOMES[u])] = u; });

  // ---------- Geometria dos estados (TopoJSON) ----------
  function decodificar(t) {
    var s = t.transform ? t.transform.scale : [1, 1], tr = t.transform ? t.transform.translate : [0, 0];
    var arcos = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [X(x * s[0] + tr[0]), Y(y * s[1] + tr[1])]; }); });
    function anel(ids) {
      var pts = [];
      ids.forEach(function (i) { var a = i < 0 ? arcos[~i].slice().reverse() : arcos[i]; for (var k = pts.length ? 1 : 0; k < a.length; k++) pts.push(a[k]); });
      return pts;
    }
    var chave = Object.keys(t.objects)[0];
    return t.objects[chave].geometries.map(function (g) {
      var polis = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
      var uf = String(g.id || "").replace(/^BR[.\-]/, "").toUpperCase();
      if (!NOMES[uf]) uf = UF_DE[norm(g.properties && g.properties.name)] || uf;
      var aneis = [], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, maior = 0, cx = 0, cy = 0;
      polis.forEach(function (p) {
        p.forEach(function (ids, n) {
          var pts = anel(ids); aneis.push(pts);
          if (n) return;
          var a = 0, sx = 0, sy = 0;
          for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            var f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
            a += f; sx += (pts[j][0] + pts[i][0]) * f; sy += (pts[j][1] + pts[i][1]) * f;
            if (pts[i][0] < x0) x0 = pts[i][0]; if (pts[i][0] > x1) x1 = pts[i][0];
            if (pts[i][1] < y0) y0 = pts[i][1]; if (pts[i][1] > y1) y1 = pts[i][1];
          }
          if (Math.abs(a) > maior && a) { maior = Math.abs(a); cx = sx / (3 * a); cy = sy / (3 * a); }
        });
      });
      var caminho = null;
      if (window.Path2D) { caminho = new Path2D(); aneis.forEach(function (pts) { pts.forEach(function (p, i) { if (i) caminho.lineTo(p[0], p[1]); else caminho.moveTo(p[0], p[1]); }); caminho.closePath(); }); }
      return { uf: uf, aneis: aneis, caminho: caminho, cx: cx, cy: cy, caixa: [x0, y0, x1, y1], area: maior };
    });
  }
  function carregarGeo() {
    var pronto = function (t) { try { estados = decodificar(t); } catch (e) { estados = null; } pedir(); };
    if (cfg.geo && window.fetch) { fetch(base + "brasil.json").then(function (r) { return r.json(); }).then(pronto).catch(function () {}); return; }
    var s = document.createElement("script");
    // Contorno servido pelo próprio site quando a geração conseguiu baixá-lo; senão, do cdnjs (com verificação de integridade se houver).
    if (cfg.geoLocal) s.src = base + "geo/datamaps.bra.min.js";
    else { s.src = GEO; s.crossOrigin = "anonymous"; s.referrerPolicy = "no-referrer"; if (cfg.geoSri) s.integrity = cfg.geoSri; }
    s.async = true;
    s.onload = function () { var d = window.Datamap; if (d && d.prototype && d.prototype.braTopo) pronto(d.prototype.braTopo); else { semGeo = true; pedir(); } };
    s.onerror = function () { semGeo = true; pedir(); };
    document.head.appendChild(s);
  }
  function comDados(f) {
    if (dados) { f(dados); return; }
    if (!window.fetch) return;
    fetch(base + "cidades.json").then(function (r) { return r.json(); }).then(function (d) { dados = d; preparar(); f(d); }).catch(function () {});
  }
  // Nem toda cidade da lista tem posição: o mapa e a distância usam só as que têm.
  function preparar() { atendidos = {}; (dados.uf || []).forEach(function (u) { atendidos[u] = 1; }); pontos = dados.c.filter(function (c) { return c.length > 4 && isFinite(c[3]) && isFinite(c[4]); }); }

  // ---------- Desenho ----------
  function medir() {
    var r = cv.getBoundingClientRect();
    if (!r.width) return false;
    D = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
    cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    return true;
  }
  function escala() {
    var x0 = X(vista[0]), x1 = X(vista[2]), y0 = Y(vista[3]), y1 = Y(vista[1]), m = 16;
    var s = Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0));
    return { s: s, ox: (W - (x1 - x0) * s) / 2 - x0 * s, oy: (H - (y1 - y0) * s) / 2 - y0 * s };
  }
  function desenhar(agora) {
    quadro = 0;
    if (!cv.offsetParent || (!W && !medir())) return;
    if (para) {
      var p = Math.min(1, (agora - t0) / DUR), k = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      for (var i = 0; i < 4; i++) vista[i] = de[i] + (para[i] - de[i]) * k;
      if (p >= 1) para = null;
    }
    var e = escala(), zoom = e.s / (W / (X(VISTAS.br[2]) - X(VISTAS.br[0])));
    var px = function (lon, lat) { return [X(lon) * e.s + e.ox, Y(lat) * e.s + e.oy]; };
    ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H);
    if (estados) {
      ctx.save(); ctx.translate(e.ox, e.oy); ctx.scale(e.s, e.s); ctx.lineJoin = "round"; ctx.lineWidth = 1.1 / e.s; ctx.strokeStyle = "#FFFFFF";
      estados.forEach(function (st) {
        ctx.fillStyle = st.uf === "MG" ? "#A9C0F0" : atendidos[st.uf] ? "#D5E1F9" : "#EFECE5";
        if (st.caminho) { ctx.fill(st.caminho, "evenodd"); ctx.stroke(st.caminho); }
        else st.aneis.forEach(function (pts) { ctx.beginPath(); pts.forEach(function (q, n) { if (n) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.fill(); ctx.stroke(); });
      });
      ctx.restore();
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "500 " + (zoom > 2 ? 13 : 11) + "px Poppins, system-ui, sans-serif";
      estados.forEach(function (st) {
        if (!NOMES[st.uf] || st.area * e.s * e.s < 900) return;
        var x = st.cx * e.s + e.ox, y = st.cy * e.s + e.oy;
        if (x < 10 || x > W - 10 || y < 10 || y > H - 10) return;
        ctx.fillStyle = atendidos[st.uf] ? "rgba(7,44,120,.62)" : "rgba(85,96,122,.6)"; ctx.fillText(st.uf, x, y);
      });
    } else {
      ctx.fillStyle = "#55607A"; ctx.textAlign = "center"; ctx.font = "13px Poppins, system-ui, sans-serif";
      ctx.fillText(semGeo ? "O contorno dos estados não carregou. As cidades seguem no mapa." : "Carregando o mapa…", W / 2, H - 18);
    }
    if (dados) {
      var caixas = [];
      // Reserva o lugar dos rótulos do CEP e da cidade em destaque, para os nomes das cidades não passarem por cima.
      if (marca) { var mm = px(marca.lon, marca.lat); caixas.push([mm[0] - 48, mm[1] - 30, mm[0] + 48, mm[1] + 10]); }
      if (perto) { var pp = px(perto[3], perto[4]); caixas.push([pp[0] - 70, pp[1] - 10, pp[0] + 70, pp[1] + 30]); }
      pontos.forEach(function (c) {
        var q = px(c[3], c[4]); if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) return;
        var r = Math.min(9, (1.3 + c[2] * .55) * Math.max(1, Math.min(2.4, zoom * .8)));
        ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 6.2832); ctx.fillStyle = "rgba(10,63,168,.85)"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "#fff"; ctx.stroke();
        if (c !== perto && zoom > 2.6 && (c[2] >= 3 || zoom > 5)) {
          ctx.font = "12px Poppins, system-ui, sans-serif"; var w = ctx.measureText(c[0]).width, bx = q[0] + r + 4, by = q[1];
          var livre = caixas.every(function (b) { return bx > b[2] || bx + w < b[0] || by - 8 > b[3] || by + 8 < b[1]; });
          if (livre && bx + w < W - 4) { caixas.push([bx, by - 8, bx + w, by + 8]); ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = "#14213D"; ctx.fillText(c[0], bx, by); }
        }
      });
    }
    var fb = px(FABRICA[0], FABRICA[1]);
    ctx.beginPath(); ctx.arc(fb[0], fb[1], 5.5, 0, 6.2832); ctx.fillStyle = "#E73337"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    var vivo = false;
    // O pulso em volta da cidade dura 5 segundos e para (nada pisca sem fim na tela).
    if (perto !== pertoVisto) { pertoVisto = perto; pertoDesde = agora; }
    var tempo = agora - pertoDesde, pulsando = !calmo && tempo < 5000;
    var pulso = pulsando ? (tempo % 1600) / 1600 : .5, m = marca ? px(marca.lon, marca.lat) : null;
    if (perto) {
      var c2 = px(perto[3], perto[4]);
      if (m) { ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(c2[0], c2[1]); ctx.strokeStyle = "#14213D"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
      ctx.beginPath(); ctx.arc(c2[0], c2[1], 9 + pulso * 12, 0, 6.2832); ctx.strokeStyle = "rgba(10,63,168," + (1 - pulso).toFixed(2) + ")"; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(c2[0], c2[1], 7, 0, 6.2832); ctx.fillStyle = "#0A3FA8"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.font = "500 12.5px Poppins, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillStyle = "#072C78"; ctx.fillText(perto[0], c2[0], c2[1] + 12);
      vivo = pulsando;
    }
    if (m) {
      ctx.beginPath(); ctx.arc(m[0], m[1], 8, 0, 6.2832); ctx.fillStyle = "#FFCC29"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#14213D"; ctx.stroke();
      ctx.font = "500 12px Poppins, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.fillStyle = "#14213D"; ctx.fillText(marca.rot || "Você", m[0], m[1] - 12);
    }
    if (para || vivo) pedir();
  }
  function pedir() { if (!quadro) quadro = requestAnimationFrame(desenhar); }
  function ver(b) {
    document.querySelectorAll("[data-ver]").forEach(function (x) { x.setAttribute("aria-pressed", String(VISTAS[x.getAttribute("data-ver")] === b)); });
    if (calmo) { vista = b.slice(); para = null; pedir(); return; }
    de = vista.slice(); para = b.slice(); t0 = performance.now(); pedir();
  }
  function enquadrar(pontos, minimo) {
    var o = 1e9, s = 1e9, l = -1e9, n = -1e9;
    pontos.forEach(function (p) { o = Math.min(o, p[0]); l = Math.max(l, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); });
    var folga = Math.max(minimo || 1.4, (l - o) * .45, (n - s) * .45);
    ver([o - folga, s - folga, l + folga, n + folga]);
  }

  // ---------- CEP ----------
  // Faixas de CEP dos Correios por estado (cinco primeiros dígitos) e a capital de cada um.
  var FAIXAS = [[1000, 19999, "SP"], [20000, 28999, "RJ"], [29000, 29999, "ES"], [30000, 39999, "MG"], [40000, 48999, "BA"], [49000, 49999, "SE"], [50000, 56999, "PE"], [57000, 57999, "AL"], [58000, 58999, "PB"], [59000, 59999, "RN"], [60000, 63999, "CE"], [64000, 64999, "PI"], [65000, 65999, "MA"], [66000, 68899, "PA"], [68900, 68999, "AP"], [69000, 69299, "AM"], [69300, 69399, "RR"], [69400, 69899, "AM"], [69900, 69999, "AC"], [70000, 72799, "DF"], [72800, 72999, "GO"], [73000, 73699, "DF"], [73700, 76799, "GO"], [76800, 76999, "RO"], [77000, 77999, "TO"], [78000, 78899, "MT"], [79000, 79999, "MS"], [80000, 87999, "PR"], [88000, 89999, "SC"], [90000, 99999, "RS"]];
  var CAPITAL = { SP: [-46.63, -23.55], RJ: [-43.17, -22.91], ES: [-40.34, -20.32], MG: [-43.94, -19.92], BA: [-38.5, -12.97], SE: [-37.07, -10.91], PE: [-34.88, -8.05], AL: [-35.74, -9.67], PB: [-34.86, -7.12], RN: [-35.21, -5.79], CE: [-38.52, -3.73], PI: [-42.8, -5.09], MA: [-44.3, -2.53], PA: [-48.5, -1.46], AP: [-51.07, .03], AM: [-60.02, -3.12], RR: [-60.67, 2.82], AC: [-67.81, -9.97], DF: [-47.88, -15.79], GO: [-49.26, -16.69], RO: [-63.9, -8.76], TO: [-48.33, -10.18], MT: [-56.1, -15.6], MS: [-54.65, -20.44], PR: [-49.27, -25.43], SC: [-48.55, -27.6], RS: [-51.23, -30.03] };
  // Em Minas, os três primeiros dígitos apontam a região: [de, até, cidade de referência, longitude, latitude].
  var MINAS = [[300, 319, "Belo Horizonte", -43.94, -19.92], [320, 323, "Contagem", -44.05, -19.93], [324, 324, "Ibirité", -44.06, -20.02], [326, 326, "Betim", -44.2, -19.97], [330, 331, "Santa Luzia", -43.85, -19.77], [332, 332, "Vespasiano", -43.92, -19.69], [334, 334, "Lagoa Santa", -43.89, -19.63], [336, 336, "Pedro Leopoldo", -44.04, -19.62], [338, 338, "Ribeirão das Neves", -44.09, -19.77], [340, 340, "Nova Lima", -43.85, -19.99], [345, 347, "Sabará", -43.81, -19.89], [350, 350, "Governador Valadares", -41.95, -18.85], [355, 355, "Divinópolis", -44.89, -20.14], [357, 357, "Sete Lagoas", -44.25, -19.47], [360, 360, "Juiz de Fora", -43.35, -21.76], [362, 362, "Barbacena", -43.77, -21.23], [370, 370, "Varginha", -45.43, -21.55], [377, 377, "Poços de Caldas", -46.56, -21.79], [380, 380, "Uberaba", -47.93, -19.75], [384, 384, "Uberlândia", -48.28, -18.92], [387, 387, "Patos de Minas", -46.52, -18.58], [394, 394, "Montes Claros", -43.86, -16.73], [398, 398, "Teófilo Otoni", -41.51, -17.86]];
  function ufDoCep(cep) { var n = parseInt(cep.slice(0, 5), 10); for (var i = 0; i < FAIXAS.length; i++) if (n >= FAIXAS[i][0] && n <= FAIXAS[i][1]) return FAIXAS[i][2]; return ""; }
  function km(a, b) {
    var r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function maisPerto(ponto) { var m = null, d = 1e9; pontos.forEach(function (c) { var x = km(ponto, [c[3], c[4]]); if (x < d) { d = x; m = c; } }); return m ? [m, d] : null; }
  function ler(url, ms) {
    var c = window.AbortController ? new AbortController() : null, t = c ? setTimeout(function () { c.abort(); }, ms) : 0;
    return fetch(url, c ? { signal: c.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  // No site publicado o CEP é consultado num serviço público para achar a cidade e a posição. Na prévia vale a tabela acima.
  function localizar(cep) {
    var uf = ufDoCep(cep), tres = parseInt(cep.slice(0, 3), 10), ref = null;
    if (uf === "MG") MINAS.forEach(function (m) { if (tres >= m[0] && tres <= m[1]) ref = m; });
    var local = { uf: uf, cidade: ref ? ref[2] : "", lon: ref ? ref[3] : null, lat: ref ? ref[4] : null, aprox: true };
    if (cfg.previa || !window.fetch) return Promise.resolve(local);
    return ler("https://cep.awesomeapi.com.br/json/" + cep, 3500).then(function (j) {
      var lat = parseFloat(j.lat), lon = parseFloat(j.lng);
      if (!j.city || !isFinite(lat) || !isFinite(lon)) throw new Error("sem posição");
      return { uf: NOMES[j.state] ? j.state : uf, cidade: String(j.city).slice(0, 60), lon: lon, lat: lat, aprox: false };
    }).catch(function () {
      return ler("https://viacep.com.br/ws/" + cep + "/json/", 3500).then(function (j) {
        if (!j || j.erro || !j.localidade) throw new Error("não achou");
        var c = dados.c.filter(function (x) { return norm(x[0]) === norm(j.localidade) && x[1] === j.uf; })[0];
        var tem = c && c.length > 4;
        return { uf: NOMES[j.uf] ? j.uf : uf, cidade: String(j.localidade).slice(0, 60), lon: tem ? c[3] : local.lon, lat: tem ? c[4] : local.lat, aprox: !tem };
      });
    }).catch(function () { return local; });
  }
  var saida = document.getElementById("cep-resultado");
  function el(tag, cls, txt) { var x = document.createElement(tag); if (cls) x.className = cls; if (txt) x.textContent = txt; return x; }
  function cartao(olho, titulo, linhas, cidade, aviso) {
    var c = el("div", "cep-cartao" + (aviso ? " aviso" : ""));
    if (olho) c.appendChild(el("p", "eyebrow", olho));
    c.appendChild(el("p", "gr", titulo));
    (linhas || []).forEach(function (t) { if (t) c.appendChild(el("p", "", t)); });
    var lojas = (cfg.lojas || []).filter(function (l) { return cidade && norm(l[2]) === norm(cidade[0]) && l[3] === cidade[1]; }).slice(0, 5);
    if (lojas.length) {
      c.appendChild(el("p", "", "Lojas em " + cidade[0] + ":"));
      var ul = el("ul"); lojas.forEach(function (l) { ul.appendChild(el("li", "", l[0] + (l[1] ? ", " + l[1] : ""))); }); c.appendChild(ul);
    } else if (cidade && cfg.previa) c.appendChild(el("p", "", "Na prévia: os nomes das lojas de cada cidade entram aqui assim que a DULAR aprovar a lista."));
    var acoes = el("div", "acoes");
    if (cfg.whats) { var w = el("a", "btn sol", "Perguntar pelo WhatsApp"); w.href = "https://wa.me/" + cfg.whats + "?text=" + encodeURIComponent("Olá! Quero saber onde comprar DULAR" + (cidade ? " perto de " + cidade[0] + ", " + cidade[1] : "") + "."); w.rel = "noopener"; acoes.appendChild(w); }
    if (cfg.fone) { var f = el("a", "btn claro", "Ligar " + cfg.fone[0]); f.href = "tel:" + cfg.fone[1]; if (aviso) f.className = "btn linha"; acoes.appendChild(f); }
    c.appendChild(acoes);
    saida.textContent = ""; saida.appendChild(c);
  }
  function listaUf(uf) { return dados.c.filter(function (c) { return c[1] === uf; }).sort(function (a, b) { return b[2] - a[2]; }); }
  function naLista(cidade, uf) { return cidade ? dados.c.filter(function (c) { return norm(c[0]) === norm(cidade) && c[1] === uf; })[0] : null; }
  function mostrar(cep, onde) {
    var bonito = cep.slice(0, 5) + "-" + cep.slice(5), uf = onde.uf, nomeUf = NOMES[uf] || uf;
    if (!uf) { marca = perto = null; pedir(); cartao("", "Não reconhecemos este CEP.", ["Confira os números e tente de novo."], null, true); return; }
    var exata = naLista(onde.cidade, uf);
    if (exata && (onde.lon === null || onde.lat === null)) {
      marca = perto = null;
      cartao("CEP " + bonito + ", " + exata[0] + ", " + uf, "Tem DULAR em " + exata[0] + ".", ["Para saber a loja mais perto do seu endereço, fale com a gente."], exata);
      var est = (estados || []).filter(function (s) { return s.uf === uf; })[0];
      if (est) ver([est.caixa[0] / K - 1, -est.caixa[3] - 1, est.caixa[2] / K + 1, -est.caixa[1] + 1]);
      pedir(); return;
    }
    if (onde.lon !== null && onde.lat !== null && pontos.length) {
      var r = maisPerto([onde.lon, onde.lat]), c = exata && exata.length > 4 ? exata : r[0], d = exata ? 0 : r[1];
      if (exata && exata.length < 5) c = exata;
      marca = { lon: onde.lon, lat: onde.lat, rot: onde.aprox ? "Sua região" : "Você" }; perto = c.length > 4 ? c : null;
      enquadrar(perto ? [[onde.lon, onde.lat], [c[3], c[4]]] : [[onde.lon, onde.lat]], 1.2);
      var onde2 = (onde.cidade ? onde.cidade + ", " : "") + uf;
      var mesma = exata ? true : onde.cidade ? norm(onde.cidade) === norm(c[0]) && uf === c[1] : d < 12;
      if (mesma) cartao("CEP " + bonito + ", " + onde2, "Tem DULAR em " + c[0] + ".", [onde.aprox ? "A posição no mapa é aproximada, pela faixa do CEP." : "", "Para saber a loja mais perto do seu endereço, fale com a gente."], c);
      else cartao("CEP " + bonito + ", " + onde2, "A cidade mais próxima com DULAR é " + c[0] + ", " + c[1] + ".", ["Fica a cerca de " + Math.max(5, Math.round(d / 5) * 5) + " km" + (onde.aprox ? " da sua região" : " de você") + ".", "Para saber a loja mais perto do seu endereço, fale com a gente."], c);
      return;
    }
    var lista = listaUf(uf); marca = perto = null;
    var st = (estados || []).filter(function (s) { return s.uf === uf; })[0];
    if (st) ver([st.caixa[0] / K - 1, -st.caixa[3] - 1, st.caixa[2] / K + 1, -st.caixa[1] + 1]);
    else if (CAPITAL[uf]) enquadrar([CAPITAL[uf]], 4);
    if (lista.length) cartao("CEP " + bonito + ", " + nomeUf, "Tem DULAR em " + nomeUf + ".", ["Principais cidades: " + lista.slice(0, 6).map(function (c) { return c[0]; }).join(", ") + ".", "Busque pelo nome da sua cidade logo abaixo ou fale com a gente."], null);
    else cartao("CEP " + bonito + ", " + nomeUf, "Ainda não temos clientes cadastrados em " + nomeUf + ".", ["Fale com o comercial: a DULAR pode indicar como comprar na sua região."], null, true);
    pedir();
  }
  var form = document.querySelector("form[data-cep]"), campo = document.getElementById("cep-campo");
  if (form && campo && saida) {
    campo.addEventListener("input", function () { var d = campo.value.replace(/\D/g, "").slice(0, 8); campo.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d; });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var cep = campo.value.replace(/\D/g, "");
      if (cep.length !== 8) { campo.setAttribute("aria-invalid", "true"); saida.textContent = ""; saida.appendChild(el("p", "mini", "Digite o CEP completo, com 8 números.")); campo.focus(); return; }
      campo.removeAttribute("aria-invalid");
      saida.textContent = ""; saida.appendChild(el("p", "mini", "Procurando…"));
      comDados(function () { localizar(cep).then(function (onde) { mostrar(cep, onde); }); });
    });
  }
  // A busca por nome de cidade também aponta a cidade no mapa.
  function focar(nome) {
    comDados(function (d) {
      var t = norm(nome); if (t.length < 2) return;
      var c = pontos.filter(function (x) { return norm(x[0]).indexOf(t) === 0; })[0];
      if (!c) return;
      marca = null; perto = c; enquadrar([[c[3], c[4]]], 1.6);
    });
  }
  var campoCid = document.getElementById("cidade-campo");
  if (campoCid) campoCid.addEventListener("input", function () { focar(campoCid.value); });
  document.querySelectorAll("[data-cidade]").forEach(function (b) { b.addEventListener("click", function () { focar(b.getAttribute("data-cidade")); }); });
  document.querySelectorAll("[data-ver]").forEach(function (b) { b.addEventListener("click", function () { marca = perto = null; ver(VISTAS[b.getAttribute("data-ver")]); }); });

  // ---------- Início ----------
  function iniciar() {
    if (!medir()) return;
    pedir();
    if (!iniciar.feito) { iniciar.feito = true; if (dados) preparar(); comDados(function () { pedir(); }); carregarGeo(); }
  }
  window.addEventListener("resize", function () { if (medir()) pedir(); });
  window.addEventListener("dular:tela", iniciar);
  iniciar();
})();
