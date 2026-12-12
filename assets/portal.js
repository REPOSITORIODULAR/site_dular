/* Portal do representante DULAR: núcleo (sessão, telas de acesso, casca, roteador e conta).
   Sem bibliotecas externas. Nada que vem do banco entra na página como HTML: tudo é texto.
   Senhas: saem do campo direto para o Supabase Auth por HTTPS. Não são guardadas, registradas nem enviadas a outro lugar. */
(function () {
  "use strict";
  const raiz = document.getElementById("portal");
  if (!raiz) return;
  const cfg = (() => { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })();
  const DEMO = !!cfg.previa;
  const API = String(cfg.url || "").replace(/\/+$/, "");
  const CHAVE = String(cfg.chave || "");
  const HIBP = String(cfg.hibp || "https://api.pwnedpasswords.com/range/");
  const BASE = ((document.currentScript && document.currentScript.src) || "").replace(/portal\.js.*$/, "");
  const GUARDA = "dular.portal.sessao", TOQUE = "dular.portal.toque";
  const OCIOSO = 30 * 60 * 1000, AVISO = 2 * 60 * 1000;
  const SILENCIO = { silencio: true };
  const aoEncerrar = [];
  const estado = { inicio: null, rota: "inicio", vez: 0, miolo: null, definirSenha: "", focar: false };
  let sessao = null, renovando = null, relogioRenovar = 0, relogioOcioso = 0, ultimoToque = Date.now(), dialogoOcioso = null;
  let falhas = 0, travaAte = 0, carregandoGestao = null;

  /* ---------- Página: só texto, nunca HTML ---------- */
  function acrescentar(no, filho) {
    if (filho === null || filho === undefined || filho === false) return;
    if (Array.isArray(filho)) { filho.forEach((f) => acrescentar(no, f)); return; }
    no.appendChild(typeof filho === "object" && filho.nodeType ? filho : document.createTextNode(String(filho)));
  }
  function el(tag, attrs) {
    const no = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") no.className = v;
      else if (k === "text") no.textContent = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") no.addEventListener(k.slice(2), v);
      else no.setAttribute(k, v === true ? "" : String(v));
    });
    for (let i = 2; i < arguments.length; i++) acrescentar(no, arguments[i]);
    return no;
  }
  function limpar(no) { while (no.firstChild) no.removeChild(no.firstChild); return no; }
  const SVG = "http://www.w3.org/2000/svg";
  const ICONES = {
    inicio: "M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z",
    tabelas: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9",
    pedido: "M12 5v14M5 12h14",
    pedidos: "M9 4h6v3H9zM7 5.5H5.5A1.5 1.5 0 0 0 4 7v12.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H17M8 12h8M8 16h5",
    materiais: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    licitacao: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 14l2 2 4-4",
    leads: "M15 19a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M16 11h6",
    conta: "M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z",
    mais: "M4 6h16M4 12h16M4 18h16",
    gestao: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
    baixar: "M12 4v11M7 11l5 5 5-5M5 20h14",
    sair: "M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9",
    voltar: "M15 5l-7 7 7 7",
  };
  function icone(nome) {
    const s = document.createElementNS(SVG, "svg");
    [["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "1.8"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"], ["focusable", "false"]].forEach(([k, v]) => s.setAttribute(k, v));
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", ICONES[nome] || "");
    s.appendChild(p);
    return s;
  }
  const fmtMoeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const moeda = (v) => (v === null || v === undefined || v === "" ? "a cotar" : fmtMoeda.format(Number(v)));
  function data(v, comHora) {
    if (!v) return "";
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T12:00:00" : v);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) + (comHora ? " às " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");
  }
  function tamanho(b) {
    const n = Number(b);
    if (!n) return "";
    return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1).replace(".", ",") + " MB";
  }
  const linkSeguro = (u) => (typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u) ? u : null);

  /* ---------- Falhas com mensagem para a pessoa ---------- */
  function Falha(mensagem, extra) {
    this.message = mensagem;
    this.status = (extra && extra.status) || 0;
    this.codigo = (extra && extra.codigo) || "";
    this.paraUsuario = !extra || extra.paraUsuario !== false;
  }
  Falha.prototype = Object.create(Error.prototype);
  const GENERICA = "Não foi possível concluir agora. Tente de novo em instantes.";
  const MSG_AUTH = {
    invalid_credentials: "E-mail ou senha incorretos.",
    invalid_grant: "E-mail ou senha incorretos.",
    email_not_confirmed: "Abra o link do convite que a DULAR enviou por e-mail antes de entrar.",
    user_banned: "Acesso suspenso. Fale com o comercial da DULAR.",
    over_request_rate_limit: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    over_email_send_rate_limit: "Muitos pedidos de e-mail. Aguarde alguns minutos e tente de novo.",
    weak_password: "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra, com pelo menos 12 caracteres.",
    same_password: "A nova senha precisa ser diferente da atual.",
    otp_expired: "Este link expirou ou já foi usado. Peça um novo.",
    mfa_verification_failed: "Código incorreto. Confira o aplicativo e tente de novo.",
    mfa_challenge_expired: "O tempo para digitar o código acabou. Tente de novo.",
    insufficient_aal: "Confirme a verificação em duas etapas para continuar.",
    captcha_failed: "Não foi possível validar o acesso. Recarregue a página e tente de novo.",
  };
  const SEM_SESSAO = ["session_not_found", "session_expired", "refresh_token_not_found", "refresh_token_already_used", "bad_jwt", "no_authorization", "user_not_found", "sem_sessao"];
  function falhaAuth(r) {
    const d = r.dados || {};
    const codigo = d.error_code || d.error || (r.status === 429 ? "over_request_rate_limit" : "");
    const sem = SEM_SESSAO.indexOf(codigo) >= 0 || ((r.status === 401 || r.status === 403) && !MSG_AUTH[codigo] && !/^(reauthentication|mfa_|insufficient)/.test(codigo));
    return new Falha(MSG_AUTH[codigo] || GENERICA, { status: r.status, codigo: sem ? "sem_sessao" : codigo, paraUsuario: !!MSG_AUTH[codigo] });
  }
  const MSG_BANCO = {
    "42501": "Você não tem acesso a esta área.",
    "23505": "Já existe um registro igual a este.",
    "23503": "Este item está em uso em outro lugar e não pode ser removido.",
    "23514": "Há um campo fora do formato esperado. Confira e tente de novo.",
    "22P02": "Há um campo fora do formato esperado. Confira e tente de novo.",
  };
  function falhaBanco(r) {
    const d = r.dados || {};
    if (d.code === "P0001" && typeof d.message === "string") return new Falha(d.message, { status: r.status, codigo: "P0001" });
    if (r.status === 401) return new Falha("Sua sessão terminou.", { status: 401, codigo: "sem_sessao", paraUsuario: false });
    return new Falha(MSG_BANCO[d.code] || (r.status === 413 ? "O arquivo passa do tamanho permitido." : GENERICA), { status: r.status, codigo: d.code || d.error || "", paraUsuario: !!MSG_BANCO[d.code] || r.status === 413 });
  }
  const mensagem = (e) => (e && e.paraUsuario && e.message ? e.message : GENERICA);
  const semSessao = (e) => !!e && (e.codigo === "sem_sessao" || e.status === 401);

  /* ---------- Rede ---------- */
  function pedir(url, op) {
    op = op || {};
    const h = { apikey: CHAVE };
    if (op.token) h.Authorization = "Bearer " + op.token;
    if (op.json !== undefined) h["Content-Type"] = "application/json";
    Object.keys(op.headers || {}).forEach((k) => { h[k] = op.headers[k]; });
    const ctl = new AbortController();
    const prazo = setTimeout(() => ctl.abort(), op.espera || 20000);
    return fetch(url, {
      method: op.method || (op.json !== undefined || op.corpo ? "POST" : "GET"), headers: h,
      body: op.json !== undefined ? JSON.stringify(op.json) : op.corpo,
      signal: ctl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    }).then((r) => r.text().then((txt) => {
      clearTimeout(prazo);
      let dados = null;
      if (txt) { try { dados = JSON.parse(txt); } catch (e) { dados = null; } }
      return { ok: r.ok, status: r.status, dados: dados };
    }), () => {
      clearTimeout(prazo);
      throw new Falha("Sem conexão com o portal. Confira a internet e tente de novo.", { codigo: "rede" });
    });
  }
  const auth = (caminho, op) => pedir(API + "/auth/v1/" + caminho, op).then((r) => { if (r.ok) return r.dados; throw falhaAuth(r); });

  /* ---------- Sessão ---------- */
  const agora = () => Math.floor(Date.now() / 1000);
  function claims(token) {
    try {
      const p = String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(Array.prototype.map.call(atob(p), (c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join("")));
    } catch (e) { return {}; }
  }
  function guardar() {
    try {
      sessionStorage.removeItem(GUARDA); localStorage.removeItem(GUARDA);
      if (sessao) (sessao.lembrar ? localStorage : sessionStorage).setItem(GUARDA, JSON.stringify({ a: sessao.access_token, r: sessao.refresh_token, e: sessao.expires_at, l: !!sessao.lembrar }));
    } catch (e) { /* sem armazenamento: a sessão vale só enquanto a página estiver aberta */ }
  }
  function ler() {
    try {
      const o = JSON.parse(sessionStorage.getItem(GUARDA) || localStorage.getItem(GUARDA) || "null");
      if (!o || typeof o.a !== "string" || typeof o.r !== "string") return null;
      return { access_token: o.a, refresh_token: o.r, expires_at: Number(o.e) || 0, lembrar: !!o.l };
    } catch (e) { return null; }
  }
  function aceitar(d, lembrar) {
    if (!d || typeof d.access_token !== "string" || typeof d.refresh_token !== "string") throw new Falha(GENERICA, { paraUsuario: false });
    sessao = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Number(d.expires_at) || agora() + (Number(d.expires_in) || 3600), lembrar: !!lembrar };
    guardar();
    agendarRenovacao();
  }
  function agendarRenovacao() {
    clearTimeout(relogioRenovar);
    if (!sessao) return;
    relogioRenovar = setTimeout(() => { renovar().catch(() => {}); }, Math.max(5, sessao.expires_at - agora() - 75) * 1000);
  }
  function encerrarLocal() {
    sessao = null; estado.inicio = null; estado.miolo = null; estado.definirSenha = "";
    clearTimeout(relogioRenovar); clearInterval(relogioOcioso);
    try { sessionStorage.removeItem(GUARDA); localStorage.removeItem(GUARDA); sessionStorage.removeItem(TOQUE); sessionStorage.removeItem("dular.portal.rascunho"); } catch (e) { /* nada a limpar */ }
    aoEncerrar.forEach((f) => { try { f(); } catch (e) { /* segue */ } });
    if (dialogoOcioso) { try { dialogoOcioso.close(); } catch (e) { /* já fechado */ } dialogoOcioso = null; }
  }
  // Uma renovação por vez, também entre abas (Web Locks): o token de renovação só pode ser usado uma vez.
  function renovar() {
    if (renovando) return renovando;
    const tarefa = () => {
      const guardada = ler();
      if (sessao && guardada && guardada.refresh_token !== sessao.refresh_token && guardada.expires_at - agora() > 60) {
        sessao = Object.assign({}, sessao, guardada);
        agendarRenovacao();
        return Promise.resolve(sessao);
      }
      if (!sessao) return Promise.reject(new Falha("Sessão encerrada.", { codigo: "sem_sessao", paraUsuario: false }));
      const lembrar = sessao.lembrar;
      return auth("token?grant_type=refresh_token", { json: { refresh_token: sessao.refresh_token } }).then((d) => { aceitar(d, lembrar); return sessao; });
    };
    renovando = (navigator.locks && navigator.locks.request ? navigator.locks.request("dular-portal-sessao", tarefa) : tarefa()).then(
      (s) => { renovando = null; return s; },
      (e) => { renovando = null; if (e && e.codigo !== "rede") perderSessao(); throw e; });
    return renovando;
  }
  function tokenValido() {
    if (!sessao) return Promise.reject(new Falha("Sessão encerrada.", { codigo: "sem_sessao", paraUsuario: false }));
    if (sessao.expires_at - agora() > 45) return Promise.resolve(sessao.access_token);
    return renovar().then((s) => s.access_token);
  }
  function comToken(fn) {
    return tokenValido().then(fn).catch((e) => {
      if (e && e.status === 401 && sessao && !e.repetida) return renovar().then((s) => fn(s.access_token)).catch((x) => { if (x) x.repetida = true; throw x; });
      throw e;
    });
  }
  const rest = (caminho, op) => comToken((t) => pedir(API + "/rest/v1/" + caminho, Object.assign({}, op, { token: t })).then((r) => { if (r.ok) return r.dados; throw falhaBanco(r); }));
  const rpc = (nome, args) => rest("rpc/" + nome, { method: "POST", json: args || {} });
  const caminhoArq = (c) => String(c).split("/").map(encodeURIComponent).join("/");
  function assinar(deposito, caminho, nomeBaixar) {
    return comToken((t) => pedir(API + "/storage/v1/object/sign/" + deposito + "/" + caminhoArq(caminho), { json: { expiresIn: 60 }, token: t }).then((r) => {
      if (!r.ok || !r.dados || typeof r.dados.signedURL !== "string") throw new Falha(r.status === 401 ? "Sua sessão terminou." : "Este arquivo não está disponível para o seu acesso.", { status: r.status, codigo: r.status === 401 ? "sem_sessao" : "arquivo" });
      return API + "/storage/v1" + r.dados.signedURL + (nomeBaixar ? "&download=" + encodeURIComponent(nomeBaixar) : "");
    }));
  }
  function enviarArquivo(deposito, caminho, arquivo) {
    return comToken((t) => pedir(API + "/storage/v1/object/" + deposito + "/" + caminhoArq(caminho), {
      method: "POST", corpo: arquivo, token: t, espera: 180000,
      headers: { "Content-Type": arquivo.type || "application/octet-stream", "x-upsert": "false", "cache-control": "3600" },
    }).then((r) => { if (r.ok) return caminho; throw falhaBanco(r); }));
  }
  const removerArquivos = (deposito, caminhos) => comToken((t) => pedir(API + "/storage/v1/object/" + deposito, { method: "DELETE", json: { prefixes: caminhos }, token: t }).then((r) => { if (r.ok) return true; throw falhaBanco(r); }));
  const funcao = (nome, corpo) => comToken((t) => pedir(API + "/functions/v1/" + nome, { json: corpo || {}, token: t, espera: 30000 }).then((r) => {
    if (r.ok) return r.dados;
    throw new Falha((r.dados && r.dados.erro) || GENERICA, { status: r.status, paraUsuario: !!(r.dados && r.dados.erro) });
  }));
  function abrirArquivo(url, nome) {
    const a = el("a", { href: url, rel: "noopener noreferrer", download: nome || "" });
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- Senha: regras locais e conferência com vazamentos conhecidos ---------- */
  function avaliarSenha(senha, email) {
    const problemas = [];
    const baixa = senha.toLowerCase(), liso = baixa.replace(/[^a-z0-9]/g, "");
    const local = String(email || "").split("@")[0].toLowerCase();
    if (senha.length < 12) problemas.push("Use pelo menos 12 caracteres.");
    if (new TextEncoder().encode(senha).length > 72) problemas.push("Use no máximo 72 caracteres.");
    if (local.length >= 4 && baixa.indexOf(local) >= 0) problemas.push("Não use o seu e-mail na senha.");
    if (/dular|condisbras|senha|password|qwerty|123456|abcdef|111111|000000/.test(liso)) problemas.push("Evite palavras e sequências óbvias, como o nome da empresa, \"senha\" ou \"123456\".");
    if (senha.length >= 12 && new Set(senha).size < 6) problemas.push("Use mais variedade de caracteres.");
    const nivel = problemas.length ? 1 : (senha.length >= 16 || (new Set(senha).size >= 10 && /[^a-zA-Z0-9]/.test(senha)) ? 3 : 2);
    return { ok: problemas.length === 0, problemas: problemas, nivel: senha ? nivel : 0 };
  }
  // k-anonimato: só os 5 primeiros caracteres do resumo SHA-1 saem do navegador. A senha nunca sai.
  async function senhaVazada(senha) {
    try {
      if (DEMO || !window.crypto || !crypto.subtle) return false;
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(senha)));
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      const ctl = new AbortController();
      const prazo = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(HIBP + hex.slice(0, 5), { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      clearTimeout(prazo);
      if (!r.ok) return false;
      const sufixo = hex.slice(5);
      return (await r.text()).split(/\r?\n/).some((l) => { const par = l.trim().split(":"); return par[0] === sufixo && Number(par[1]) > 0; });
    } catch (e) { return false; }
  }

  /* ---------- Peças de interface ---------- */
  function btn(rotulo, op) {
    op = op || {};
    return el(op.href ? "a" : "button", { class: "pt-btn" + (op.cls ? " " + op.cls : ""), type: op.href ? null : (op.tipo || "button"), href: op.href || null, rel: op.fora ? "noopener noreferrer" : null, target: op.fora ? "_blank" : null, onclick: op.acao || null }, op.icone ? icone(op.icone) : null, rotulo);
  }
  async function ocupado(botao, tarefa) {
    if (!botao) return tarefa();
    if (botao.getAttribute("aria-busy") === "true") return undefined;
    botao.setAttribute("aria-busy", "true"); botao.disabled = true;
    try { return await tarefa(); } finally { botao.removeAttribute("aria-busy"); botao.disabled = false; }
  }
  function aviso(tipo, texto) {
    const a = el("div", { class: "pt-aviso" + (tipo ? " " + tipo : ""), role: tipo === "erro" ? "alert" : "status", hidden: !texto });
    if (texto) a.textContent = texto;
    return a;
  }
  function dizer(caixa, texto) { caixa.textContent = texto || ""; caixa.hidden = !texto; }
  function toast(texto) {
    document.querySelectorAll(".pt-toast").forEach((t) => t.remove());
    const t = el("div", { class: "pt-toast", role: "status", "aria-live": "polite", text: texto });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 5200);
  }
  // Campo de formulário com rótulo, dica e erro ligados ao campo (aria-describedby).
  function campo(op) {
    const tag = op.tipo === "textarea" || op.tipo === "select" ? op.tipo : "input";
    const input = el(tag, Object.assign({
      id: op.id, name: op.nome || op.id, type: tag === "input" ? (op.tipo || "text") : null, autocomplete: op.auto || "off",
      required: op.obrigatorio, maxlength: op.max, inputmode: op.modo, placeholder: op.exemplo,
      "aria-describedby": (op.dica ? op.id + "-dica " : "") + op.id + "-erro",
    }, op.attrs || {}));
    (op.opcoes || []).forEach((o) => input.appendChild(el("option", { value: o[0], text: o[1] })));
    if (op.valor !== undefined && op.valor !== null) input.value = op.valor;
    const erro = el("span", { class: "pt-erro", id: op.id + "-erro", hidden: true });
    const caixa = el("div", { class: "pt-campo" + (op.inteiro ? " inteiro" : "") },
      el("label", { for: op.id }, op.rotulo, op.obrigatorio || op.semOpcional ? null : el("span", { class: "pt-mudo" }, " (opcional)")),
      op.envolver ? op.envolver(input) : input,
      op.dica ? el("span", { class: "pt-dica", id: op.id + "-dica", text: op.dica }) : null, erro);
    return { caixa: caixa, input: input, erro: erro };
  }
  function campoSenha(op) {
    const c = campo(Object.assign({ tipo: "password", obrigatorio: true, max: 128, attrs: { autocapitalize: "none", spellcheck: "false" } }, op, {
      envolver: (input) => {
        const olho = el("button", { type: "button", "aria-pressed": "false", "aria-controls": op.id, text: "Mostrar" });
        olho.addEventListener("click", () => {
          const ver = input.type === "password";
          input.type = ver ? "text" : "password";
          olho.textContent = ver ? "Ocultar" : "Mostrar";
          olho.setAttribute("aria-pressed", String(ver));
        });
        return el("div", { class: "pt-senha" }, input, olho);
      },
    }));
    return c;
  }
  function marcar(c, texto) {
    c.input.setAttribute("aria-invalid", "true");
    c.erro.textContent = texto; c.erro.hidden = false;
    c.input.addEventListener("input", () => { c.input.removeAttribute("aria-invalid"); c.erro.hidden = true; }, { once: true });
    c.input.focus();
  }
  function aoEnviar(form, tarefa, caixaErro) {
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (caixaErro) dizer(caixaErro, "");
      ocupado(form.querySelector("button[type=submit]"), async () => {
        try { await tarefa(); } catch (e) {
          if (e === SILENCIO) return;
          if (semSessao(e) && estado.inicio) { perderSessao(); return; }
          if (caixaErro) dizer(caixaErro, mensagem(e));
        }
      });
    });
    return form;
  }
  function dialogo(titulo, montar, op) {
    const id = "pt-dlg-" + Math.random().toString(36).slice(2, 8);
    const d = el("dialog", { class: "pt-dialogo" + (op && op.largo ? " largo" : ""), "aria-labelledby": id });
    const fechar = () => { try { d.close(); } catch (e) { d.remove(); } };
    acrescentar(d, montar(el("h2", { id: id, text: titulo }), fechar));
    d.addEventListener("close", () => d.remove());
    document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    return d;
  }
  function confirmar(titulo, texto, rotuloSim, perigo) {
    return new Promise((ok) => {
      let resposta = false;
      const d = dialogo(titulo, (h, fechar) => el("div", { class: "pt-dialogo-dentro" }, h, el("p", { text: texto }),
        el("div", { class: "pt-acoes" }, btn("Cancelar", { cls: "linha", acao: fechar }), btn(rotuloSim || "Confirmar", { cls: perigo ? "perigo" : "", acao: () => { resposta = true; fechar(); } }))));
      d.addEventListener("close", () => ok(resposta));
    });
  }
  const carga = () => el("div", { class: "pt-carga", role: "status" }, el("span", { class: "pt-so-leitor", text: "Carregando…" }), el("i"), el("i"), el("i"));
  const vazio = (titulo, texto, acao) => el("div", { class: "pt-vazio" }, el("b", { text: titulo }), texto ? el("span", { text: texto }) : null, acao || null);
  const tag = (texto, tipo) => el("span", { class: "pt-tag" + (tipo ? " " + tipo : ""), text: texto });
  const cab = (titulo, sub, acoes) => el("div", { class: "pt-cab" }, el("div", null, el("h1", { text: titulo }), sub ? el("p", { class: "pt-mudo", text: sub }) : null), acoes ? el("div", { class: "pt-acoes" }, acoes) : null);
  // Atalho para as telas do portal. Na prévia a navegação fica na memória, sem mexer no endereço.
  function lig(rota, conteudo, attrs) {
    const a = el("a", Object.assign({ href: DEMO ? "#representante" : "#/" + rota, "data-pt-rota": rota }, attrs || {}), conteudo);
    if (DEMO) a.addEventListener("click", (ev) => { ev.preventDefault(); ir(rota); });
    return a;
  }

  /* ---------- Telas de acesso ---------- */
  function molduraAcesso(titulo, conteudo) {
    limpar(raiz);
    raiz.className = "pt";
    const lado = el("div", { class: "pt-acesso-marca" },
      el("a", { href: DEMO ? "#inicio" : "/", "aria-label": "DULAR, voltar ao site" }, el("img", { src: BASE + "logo-branca.svg", alt: "DULAR Produtos de Limpeza", width: "151", height: "88" })),
      el("div", { class: "pt-fios", "aria-hidden": "true" }, el("i"), el("i"), el("i")),
      el("p", { class: "pt-titulo", text: "Portal do representante" }),
      el("ul", null, el("li", { text: "Tabelas de preço da sua região, por volume." }), el("li", { text: "Pedidos enviados direto para a DULAR." }), el("li", { text: "Materiais de venda e documentos para licitação." })));
    const h = el("h1", { text: titulo, tabindex: "-1" });
    const forma = el("div", { class: "pt-acesso-form" }, h, conteudo,
      el("p", { class: "pt-rodape-legal" }, el("a", { href: DEMO ? "#privacidade" : "/privacidade/", text: "Privacidade" }), el("a", { href: DEMO ? "#termos" : "/termos/", text: "Termos de uso" }), el("a", { href: DEMO ? "#inicio" : "/", text: "Voltar ao site" })));
    acrescentar(raiz, [DEMO ? el("div", { class: "pt-demo", text: "Demonstração do portal com dados de exemplo. Nada aqui é real." }) : null, el("div", { class: "pt-acesso" }, lado, forma)]);
    if (estado.focar) h.focus({ preventScroll: true });
    estado.focar = true;
    if (!DEMO) document.title = titulo + " | Portal DULAR";
    return forma;
  }
  function telaEntrar(nota) {
    encerrarLocal();
    if (DEMO) {
      molduraAcesso("Entrar", [
        el("p", { class: "pt-aviso", text: "Nesta prévia não existe login de verdade. Escolha um perfil de exemplo para conhecer as telas." }),
        btn("Ver como representante (exemplo)", { cls: "cheio", acao: () => entrarDemo("representante") }),
        btn("Ver como gestão da DULAR (exemplo)", { cls: "cheio linha", acao: () => entrarDemo("admin") }),
        el("p", { class: "pt-dica", text: "No site publicado, o acesso é individual: e-mail, senha de 12 caracteres ou mais e verificação em duas etapas." })]);
      return;
    }
    const erro = aviso("erro");
    const email = campo({ id: "pt-email", rotulo: "E-mail", tipo: "email", auto: "username", obrigatorio: true, modo: "email", max: 160, attrs: { autocapitalize: "none", spellcheck: "false" } });
    const senha = campoSenha({ id: "pt-senha", rotulo: "Senha", auto: "current-password" });
    const lembrar = el("input", { type: "checkbox", id: "pt-lembrar" });
    const form = aoEnviar(el("form", { novalidate: true }, email.caixa, senha.caixa,
      el("label", { class: "pt-marca-opcao", for: "pt-lembrar" }, lembrar, el("span", null, "Manter conectado neste aparelho", el("span", { class: "pt-dica pt-em-linha", text: "Marque só em celular ou computador de uso pessoal." }))),
      erro, btn("Entrar", { tipo: "submit", cls: "cheio" })), async () => {
      const e = email.input.value.trim().toLowerCase(), s = senha.input.value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { marcar(email, "Informe o seu e-mail."); throw SILENCIO; }
      if (!s) { marcar(senha, "Informe a sua senha."); throw SILENCIO; }
      if (Date.now() < travaAte) throw new Falha("Muitas tentativas seguidas. Aguarde " + Math.ceil((travaAte - Date.now()) / 1000) + " segundos e tente de novo.");
      let d;
      try { d = await auth("token?grant_type=password", { json: { email: e, password: s } }); } catch (x) {
        senha.input.value = "";
        if (x.codigo === "invalid_credentials" || x.codigo === "invalid_grant") { falhas += 1; if (falhas >= 5) travaAte = Date.now() + Math.min(300, 30 * (falhas - 4)) * 1000; }
        if (x.codigo === "sem_sessao") throw new Falha(MSG_AUTH.invalid_credentials);
        senha.input.focus();
        throw x;
      }
      senha.input.value = ""; falhas = 0;
      aceitar(d, lembrar.checked);
      await iniciar();
    }, erro);
    molduraAcesso("Entrar", [
      nota ? aviso(nota.tipo, nota.texto) : null, form,
      el("p", null, el("button", { type: "button", class: "pt-btn texto", onclick: telaRecuperar, text: "Esqueci minha senha" })),
      el("p", { class: "pt-dica", text: "Primeiro acesso? O convite chega por e-mail, enviado pela DULAR. É por ele que você cria a sua senha." })]);
  }
  function telaRecuperar() {
    const erro = aviso("erro"), certo = aviso("ok");
    const email = campo({ id: "pt-email-rec", rotulo: "E-mail cadastrado", tipo: "email", auto: "username", obrigatorio: true, modo: "email", max: 160, attrs: { autocapitalize: "none", spellcheck: "false" } });
    const form = aoEnviar(el("form", { novalidate: true }, email.caixa, erro, certo, btn("Enviar link", { tipo: "submit", cls: "cheio" })), async () => {
      const e = email.input.value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { marcar(email, "Informe o seu e-mail."); throw SILENCIO; }
      dizer(certo, "");
      try { await auth("recover?redirect_to=" + encodeURIComponent(location.origin + location.pathname), { json: { email: e } }); } catch (x) {
        if (x.codigo === "over_email_send_rate_limit" || x.codigo === "over_request_rate_limit" || x.codigo === "rede") throw x;
      }
      // A resposta é a mesma, exista ou não o cadastro: quem pede não descobre quais e-mails têm acesso.
      dizer(certo, "Se este e-mail tiver acesso ao portal, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.");
      form.querySelector("button[type=submit]").hidden = true;
    }, erro);
    molduraAcesso("Criar nova senha", [el("p", { text: "Digite o e-mail do seu cadastro. Enviamos um link para você criar uma nova senha." }), form,
      el("p", null, el("button", { type: "button", class: "pt-btn texto", onclick: () => telaEntrar(), text: "Voltar para a entrada" }))]);
  }
  function telaDefinirSenha() {
    const convite = estado.definirSenha === "invite";
    const emailConta = claims(sessao.access_token).email || "";
    const erro = aviso("erro");
    const usuario = el("input", { type: "email", name: "username", autocomplete: "username", value: emailConta, class: "pt-so-leitor", tabindex: "-1", "aria-hidden": "true", readonly: true });
    const nova = campoSenha({ id: "pt-nova", rotulo: "Nova senha", auto: "new-password", dica: "Pelo menos 12 caracteres. Uma frase com palavras soltas funciona bem." });
    const repete = campoSenha({ id: "pt-repete", rotulo: "Repita a nova senha", auto: "new-password" });
    const barra = el("div", { class: "pt-forca", "data-nivel": "0", "aria-hidden": "true" }, el("i"));
    const forca = el("span", { class: "pt-dica", role: "status" });
    nova.input.addEventListener("input", () => {
      const a = avaliarSenha(nova.input.value, emailConta);
      barra.setAttribute("data-nivel", String(a.nivel));
      barra.firstChild.style.width = ["0", "34%", "67%", "100%"][a.nivel];
      forca.textContent = a.nivel === 0 ? "" : a.nivel === 1 ? a.problemas[0] : a.nivel === 2 ? "Boa senha." : "Senha forte.";
    });
    const form = aoEnviar(el("form", { novalidate: true }, usuario, nova.caixa, barra, forca, repete.caixa, erro, btn(convite ? "Criar senha e entrar" : "Salvar nova senha", { tipo: "submit", cls: "cheio" })), async () => {
      const s = nova.input.value, a = avaliarSenha(s, emailConta);
      if (!a.ok) { marcar(nova, a.problemas[0]); throw SILENCIO; }
      if (s !== repete.input.value) { marcar(repete, "As duas senhas precisam ser iguais."); throw SILENCIO; }
      if (await senhaVazada(s)) { marcar(nova, "Esta senha aparece em vazamentos conhecidos da internet. Escolha outra."); throw SILENCIO; }
      await auth("user", { method: "PUT", json: { password: s }, token: await tokenValido() });
      nova.input.value = ""; repete.input.value = "";
      estado.definirSenha = "";
      pedir(API + "/auth/v1/logout?scope=others", { method: "POST", token: sessao.access_token }).catch(() => {});
      rpc("portal_registrar", { p_acao: "senha_alterada" }).catch(() => {});
      await iniciar();
    }, erro);
    molduraAcesso(convite ? "Crie a sua senha" : "Criar nova senha", [
      el("p", { text: convite ? "Bem-vindo ao portal da DULAR. Para começar, crie a senha do seu acesso." : "Escolha a nova senha do seu acesso." }),
      emailConta ? el("p", { class: "pt-dica", text: "Conta: " + emailConta }) : null, form]);
  }
  function campoCodigo(id) {
    return campo({ id: id, rotulo: "Código de 6 números", auto: "one-time-code", obrigatorio: true, modo: "numeric", max: 6, attrs: { class: "pt-otp", pattern: "[0-9]{6}", autocapitalize: "none", spellcheck: "false" } });
  }
  async function confirmarCodigo(fatorId, c) {
    const codigo = c.input.value.replace(/\D/g, "");
    if (codigo.length !== 6) { marcar(c, "Digite os 6 números que aparecem no aplicativo."); throw SILENCIO; }
    const t = await tokenValido(), lembrar = sessao.lembrar;
    const desafio = await auth("factors/" + fatorId + "/challenge", { method: "POST", json: {}, token: t });
    let d;
    try { d = await auth("factors/" + fatorId + "/verify", { json: { challenge_id: desafio.id, code: codigo }, token: t }); } catch (x) { c.input.value = ""; c.input.focus(); throw x; }
    aceitar(d, lembrar);
  }
  async function telaEtapa() {
    let fator;
    try {
      const u = await auth("user", { token: await tokenValido() });
      fator = (u.factors || []).find((f) => f.status === "verified" && (f.factor_type || "totp") === "totp");
    } catch (e) { if (semSessao(e)) return telaEntrar({ tipo: "alerta", texto: "Sua sessão terminou. Entre de novo." }); return telaFalha(e); }
    if (!fator) return telaFalha(new Falha("Não encontramos a sua verificação em duas etapas. Fale com um gestor da DULAR.", {}));
    const erro = aviso("erro"), c = campoCodigo("pt-codigo");
    const form = aoEnviar(el("form", { novalidate: true }, c.caixa, erro, btn("Confirmar", { tipo: "submit", cls: "cheio" })), async () => { await confirmarCodigo(fator.id, c); await iniciar(); }, erro);
    molduraAcesso("Verificação em duas etapas", [el("p", { text: "Abra o aplicativo autenticador no seu celular e digite o código do Portal DULAR." }), form,
      el("p", { class: "pt-dica", text: "Trocou de celular ou perdeu o aplicativo? Peça a um gestor da DULAR para redefinir a sua verificação." }),
      el("p", null, el("button", { type: "button", class: "pt-btn texto", onclick: () => sair(), text: "Sair" }))]);
    return undefined;
  }
  async function telaCadastrarEtapa(obrigatoria) {
    let novo;
    try {
      const t = await tokenValido();
      const u = await auth("user", { token: t });
      for (const f of (u.factors || [])) if (f.status !== "verified") await auth("factors/" + f.id, { method: "DELETE", token: t }).catch(() => {});
      novo = await auth("factors", { json: { factor_type: "totp", friendly_name: "Portal DULAR" }, token: t });
    } catch (e) { if (semSessao(e)) return telaEntrar({ tipo: "alerta", texto: "Sua sessão terminou. Entre de novo." }); return telaFalha(e); }
    const totp = novo.totp || {};
    const qr = typeof totp.qr_code === "string" && totp.qr_code.indexOf("<svg") === 0 ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(totp.qr_code)
      : (typeof totp.qr_code === "string" && totp.qr_code.indexOf("data:image/svg+xml") === 0 ? totp.qr_code : "");
    const erro = aviso("erro"), c = campoCodigo("pt-codigo-novo");
    const form = aoEnviar(el("form", { novalidate: true }, c.caixa, erro, btn("Ativar verificação", { tipo: "submit", cls: "cheio" })), async () => {
      await confirmarCodigo(novo.id, c);
      rpc("portal_registrar", { p_acao: "etapa_ativada" }).catch(() => {});
      await iniciar();
      toast("Verificação em duas etapas ativada.");
    }, erro);
    molduraAcesso("Proteja o seu acesso", [
      el("p", { text: obrigatoria ? "Quem cuida da gestão do portal precisa da verificação em duas etapas. Leva um minuto." : "Com a verificação em duas etapas, só a senha não basta para entrar na sua conta." }),
      el("ol", { class: "pt-passos-texto" }, el("li", { text: "Instale um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator ou Authy)." }), el("li", { text: "No aplicativo, leia o código abaixo." }), el("li", { text: "Digite aqui os 6 números que o aplicativo mostrar." })),
      el("div", { class: "pt-qr" }, qr ? el("img", { src: qr, alt: "Código QR para ler com o aplicativo autenticador", width: "176", height: "176" }) : null,
        el("div", null, el("p", { class: "pt-dica", text: "Não consegue ler? Digite esta chave no aplicativo:" }), el("p", { class: "pt-codigo", text: totp.secret || "" }))),
      form,
      el("p", null, el("button", { type: "button", class: "pt-btn texto", onclick: () => (obrigatoria ? sair() : iniciar()), text: obrigatoria ? "Sair" : "Agora não" }))]);
    return undefined;
  }
  function telaSituacao(tipo) {
    molduraAcesso(tipo === "suspenso" ? "Acesso suspenso" : "Acesso não liberado", [
      el("p", { text: tipo === "suspenso" ? "O seu acesso ao portal está suspenso. Para reativar, fale com o comercial da DULAR." : "Esta conta não está ligada a um cadastro de representante. Fale com o comercial da DULAR." }),
      btn("Sair", { cls: "linha", acao: () => sair() })]);
  }
  function telaFalha(e) {
    molduraAcesso("Não foi possível abrir o portal", [aviso("erro", mensagem(e)),
      el("div", { class: "pt-acoes" }, btn("Tentar de novo", { acao: () => iniciar() }), btn("Sair", { cls: "linha", acao: () => sair() }))]);
  }
  // Link com token_hash (modelo de e-mail recomendado): só é trocado por sessão depois de um clique da pessoa.
  // Assim, programas de e-mail que abrem links sozinhos não gastam o convite.
  function telaAbrirLink(link) {
    const erro = aviso("erro");
    const tipos = { invite: "invite", recovery: "recovery", magiclink: "magiclink", signup: "signup", email: "email", email_change: "email_change" };
    const tipo = tipos[link.tipo] || "email";
    const botao = btn("Continuar", { cls: "cheio", acao: () => ocupado(botao, async () => {
      dizer(erro, "");
      try {
        aceitar(await auth("verify", { json: { type: tipo, token_hash: link.token_hash } }), false);
        if (tipo === "invite" || tipo === "recovery") estado.definirSenha = tipo;
        await iniciar();
      } catch (e) { dizer(erro, e.codigo === "sem_sessao" ? MSG_AUTH.otp_expired : mensagem(e)); }
    }) });
    molduraAcesso(tipo === "invite" ? "Você foi convidado" : "Continuar", [
      el("p", { text: tipo === "invite" ? "A DULAR liberou o seu acesso ao portal do representante. Continue para criar a sua senha." : "Continue para acessar o portal." }), erro, botao,
      el("p", null, el("button", { type: "button", class: "pt-btn texto", onclick: () => telaEntrar(), text: "Ir para a entrada" }))]);
  }
  // Tokens que chegam pelo endereço (convite e nova senha) saem do endereço antes de qualquer outra coisa.
  function capturarLink() {
    const bruto = location.hash && location.hash.charAt(1) !== "/" ? location.hash.slice(1) : "";
    const p = new URLSearchParams(bruto), q = new URLSearchParams(location.search || "");
    let achou = null;
    if (p.get("access_token") && p.get("refresh_token")) achou = { tipo: p.get("type") || "", access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_in: Number(p.get("expires_in")) || 3600 };
    else if (p.get("token_hash") || q.get("token_hash")) achou = { tipo: p.get("type") || q.get("type") || "", token_hash: p.get("token_hash") || q.get("token_hash") };
    else if (p.get("error_code") || p.get("error") || q.get("error_code")) achou = { erro: p.get("error_code") || q.get("error_code") || p.get("error") };
    if (achou || q.get("code")) { try { history.replaceState(null, "", location.pathname); } catch (e) { location.hash = ""; } }
    return achou;
  }

  /* ---------- Entrada e saída ---------- */
  function entrarDemo(perfil) {
    estado.inicio = P.dados.inicioDemo(perfil);
    estado.rota = perfil === "admin" ? "gestao" : "inicio";
    montarCasca(); desenhar();
  }
  async function iniciar() {
    if (DEMO) return telaEntrar();
    if (!sessao) return telaEntrar();
    if (estado.definirSenha) {
      try {
        const u = await auth("user", { token: await tokenValido() });
        if ((u.factors || []).some((f) => f.status === "verified") && claims(sessao.access_token).aal !== "aal2") return telaEtapa();
      } catch (e) { if (semSessao(e)) return telaEntrar({ tipo: "alerta", texto: "Este link expirou ou já foi usado. Peça um novo." }); return telaFalha(e); }
      return telaDefinirSenha();
    }
    let ini;
    try { ini = await rpc("portal_inicio"); } catch (e) {
      if (semSessao(e)) return telaEntrar({ tipo: "alerta", texto: "Sua sessão terminou. Entre de novo." });
      return telaFalha(e);
    }
    estado.inicio = null;
    if (ini && ini.situacao === "sessao_encerrada") { encerrarLocal(); return telaEntrar({ tipo: "alerta", texto: "Sua sessão terminou. Entre de novo." }); }
    if (!ini || ini.situacao === "sem_cadastro" || ini.situacao === "suspenso") return telaSituacao(ini && ini.situacao);
    if (ini.situacao === "falta_etapa") return telaEtapa();
    if (ini.situacao === "gestor_sem_etapa") return telaCadastrarEtapa(true);
    // Quem cuida da gestão nunca fica com a sessão guardada no aparelho.
    if (ini.papel === "admin" && sessao.lembrar) { sessao.lembrar = false; guardar(); }
    estado.inicio = ini;
    ultimaConferencia = Date.now();
    montarCasca(); vigiar(); desenhar();
    return undefined;
  }
  function sair(motivo) {
    const s = sessao;
    if (s && !DEMO && estado.inicio) rpc("portal_registrar", { p_acao: "saiu" }).catch(() => {});
    encerrarLocal();
    if (s && !DEMO) pedir(API + "/auth/v1/logout?scope=local", { method: "POST", token: s.access_token }).catch(() => {});
    telaEntrar(motivo === "ocioso" ? { tipo: "alerta", texto: "A sessão foi encerrada por segurança depois de 30 minutos sem uso." } : { tipo: "ok", texto: "Você saiu do portal." });
  }
  function perderSessao() {
    if (!sessao && !estado.inicio) return;
    encerrarLocal();
    telaEntrar({ tipo: "alerta", texto: "Sua sessão terminou. Entre de novo." });
  }
  // Pergunta ao serviço de contas se a sessão ainda existe. Sem isso, uma sessão encerrada em outro aparelho
  // só seria percebida aqui na próxima renovação do token.
  let ultimaConferencia = 0;
  function conferirSessao(intervalo) {
    if (DEMO || !sessao || !estado.inicio || Date.now() - ultimaConferencia < intervalo) return;
    ultimaConferencia = Date.now();
    tokenValido().then((t) => auth("user", { token: t })).catch((e) => { if (semSessao(e)) perderSessao(); });
  }
  function vigiar() {
    clearInterval(relogioOcioso);
    ultimoToque = Date.now();
    relogioOcioso = setInterval(() => {
      if (!sessao) return;
      const parado = Date.now() - ultimoToque;
      try { sessionStorage.setItem(TOQUE, String(ultimoToque)); } catch (e) { /* sem armazenamento */ }
      if (parado >= OCIOSO) sair("ocioso");
      else if (parado >= OCIOSO - AVISO && !dialogoOcioso) {
        dialogoOcioso = dialogo("Você ainda está aí?", (h, fechar) => el("div", { class: "pt-dialogo-dentro" }, h,
          el("p", { text: "Por segurança, a sessão será encerrada em 2 minutos sem uso." }),
          el("div", { class: "pt-acoes" }, btn("Sair agora", { cls: "linha", acao: () => { fechar(); sair(); } }), btn("Continuar conectado", { acao: fechar }))));
        dialogoOcioso.addEventListener("close", () => { dialogoOcioso = null; ultimoToque = Date.now(); });
      }
    }, 15000);
  }

  /* ---------- Casca e roteador ---------- */
  const MENU = [["inicio", "Início", "inicio", "Início"], ["tabelas", "Tabelas de preço", "tabelas", "Tabelas"], ["pedido", "Novo pedido", "pedido", "Novo"], ["pedidos", "Meus pedidos", "pedidos", "Pedidos"],
    ["materiais", "Materiais de venda", "materiais"], ["licitacao", "Licitação", "licitacao"], ["leads", "Contatos para atender", "leads"], ["conta", "Minha conta", "conta"]];
  const MENU_GESTAO = [["gestao", "Painel", "gestao"], ["gestao-pedidos", "Pedidos", "pedidos"], ["gestao-representantes", "Representantes", "leads"], ["gestao-regioes", "Regiões", "gestao"], ["gestao-tabelas", "Tabelas de preço", "tabelas"],
    ["gestao-materiais", "Materiais e documentos", "materiais"], ["gestao-comunicados", "Comunicados", "gestao"], ["gestao-atendimento", "Atendimento do site", "gestao"], ["gestao-registros", "Registros de acesso", "licitacao"]];
  function listaNav(itens, comIcone) {
    return itens.map((m) => lig(m[0], [comIcone ? icone(m[2] || "gestao") : null, el("span", { text: m[1] })]));
  }
  function montarCasca() {
    const ini = estado.inicio, admin = ini.papel === "admin";
    limpar(raiz);
    raiz.className = "pt";
    const miolo = el("div", { class: "pt-miolo", id: "pt-miolo" });
    estado.miolo = miolo;
    const navLado = el("nav", { class: "pt-lado pt-nav", "aria-label": "Portal" }, listaNav(MENU, true),
      admin ? [el("p", { class: "pt-nav-titulo", text: "Gestão da DULAR" }), listaNav(MENU_GESTAO, true)] : null);
    const mais = el("div", { class: "pt-mais pt-nav", id: "pt-mais", hidden: true }, listaNav(MENU.slice(4), true),
      admin ? [el("p", { class: "pt-nav-titulo", text: "Gestão da DULAR" }), listaNav(MENU_GESTAO, true)] : null);
    const botaoMais = el("button", { type: "button", "aria-expanded": "false", "aria-controls": "pt-mais" }, icone("mais"), el("span", { text: "Mais" }));
    const alternarMais = (abrir) => { mais.hidden = !abrir; botaoMais.setAttribute("aria-expanded", String(abrir)); };
    botaoMais.addEventListener("click", () => alternarMais(mais.hidden));
    mais.addEventListener("click", (ev) => { if (ev.target.closest("a")) alternarMais(false); });
    const abas = el("nav", { class: "pt-abas pt-nav-abas", "aria-label": "Atalhos do portal" },
      MENU.slice(0, 4).map((m) => lig(m[0], [icone(m[2]), el("span", { text: m[3] })], { "aria-label": m[1] })), botaoMais);
    acrescentar(raiz, [
      DEMO ? el("div", { class: "pt-demo", text: "Demonstração com dados de exemplo. Nada aqui é real, e nada do que você fizer fica gravado." }) : null,
      el("header", { class: "pt-topo" }, el("div", { class: "pt-topo-dentro" },
        el("a", { href: DEMO ? "#inicio" : "/", "aria-label": "DULAR, voltar ao site" }, el("img", { src: BASE + "logo-branca.svg", alt: "DULAR", width: "151", height: "88" })),
        el("span", { class: "pt-onde", text: "Portal do representante" }),
        el("span", { class: "pt-quem", text: ini.eu.nome }),
        btn("Sair", { icone: "sair", acao: () => (DEMO ? telaEntrar() : sair()) }))),
      el("div", { class: "pt-corpo" }, navLado, el("div", { class: "pt-principal" }, miolo)),
      mais, abas]);
  }
  function rotaAtual() {
    if (DEMO) return estado.rota || "inicio";
    return location.hash.indexOf("#/") === 0 ? location.hash.slice(2) : (estado.inicio && estado.inicio.papel === "admin" ? "gestao" : "inicio");
  }
  function ir(rota) {
    if (DEMO) { estado.rota = rota; desenhar(); return; }
    if (location.hash === "#/" + rota) desenhar(); else location.hash = "#/" + rota;
  }
  function carregarGestao() {
    if (P.telas.gestao) return Promise.resolve();
    if (!carregandoGestao) {
      carregandoGestao = new Promise((ok, erro) => {
        const s = el("script", { src: BASE + "portal-gestao.js" });
        s.onload = () => ok();
        s.onerror = () => { carregandoGestao = null; erro(new Falha("Não foi possível carregar a área de gestão. Recarregue a página.")); };
        document.head.appendChild(s);
      });
    }
    return carregandoGestao;
  }
  async function desenhar() {
    if (!estado.inicio || !estado.miolo) return;
    const vez = ++estado.vez, miolo = estado.miolo;
    const partes = rotaAtual().split("/"), nome = partes[0] || "inicio", param = partes.slice(1).join("/");
    conferirSessao(5 * 60 * 1000);
    raiz.querySelectorAll("[data-pt-rota]").forEach((a) => { if (a.getAttribute("data-pt-rota") === nome) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    limpar(miolo).appendChild(carga());
    try {
      if (nome.indexOf("gestao") === 0) {
        if (estado.inicio.papel !== "admin") throw new Falha("Esta área é restrita à gestão da DULAR.");
        await carregarGestao();
      }
      const tela = P.telas[nome] || P.telas.inicio;
      if (!tela) throw new Falha("Não foi possível carregar esta tela. Recarregue a página.");
      const no = await tela.desenhar(param);
      if (vez !== estado.vez || !estado.inicio) return;
      limpar(miolo); acrescentar(miolo, no);
      if (!DEMO) document.title = tela.titulo + " | Portal DULAR";
      const h1 = miolo.querySelector("h1");
      if (h1) { h1.setAttribute("tabindex", "-1"); if (estado.focar) h1.focus({ preventScroll: true }); }
      estado.focar = true;
      window.scrollTo(0, 0);
    } catch (e) {
      if (vez !== estado.vez) return;
      if (semSessao(e)) { perderSessao(); return; }
      limpar(miolo);
      acrescentar(miolo, [el("h1", { text: "Não foi possível abrir esta tela" }), aviso("erro", mensagem(e)), el("div", { class: "pt-acoes" }, btn("Tentar de novo", { acao: () => desenhar() }))]);
    }
  }

  /* ---------- Dados (o que as telas pedem ao banco) ---------- */
  const eu = () => estado.inicio.eu.id;
  const dados = {
    comunicados: () => rest("comunicados?select=id,titulo,corpo,fixado,publicado_em&publicado=is.true&order=fixado.desc,publicado_em.desc&limit=20"),
    tabelas: () => rest("tabelas_preco?select=id,titulo,descricao,vigencia_inicio,vigencia_fim,todas_regioes,arquivo_path,arquivo_nome,arquivo_tamanho,tabela_preco_regioes(regioes(nome))&publicada=is.true&vigencia_inicio=lte." + hoje() + "&or=(vigencia_fim.is.null,vigencia_fim.gte." + hoje() + ")&order=vigencia_inicio.desc"),
    itens: (tabela) => rest("tabela_preco_itens?select=id,produto_slug,descricao,embalagem,unidade_venda,qtd_minima,preco&tabela_id=eq." + encodeURIComponent(tabela) + "&order=descricao,embalagem,qtd_minima&limit=5000"),
    catalogo: () => rest("produtos?select=slug,nome,embalagens,versoes&publicado=is.true&order=ordem"),
    materiais: (secao) => rest("materiais?select=id,secao,categoria,titulo,descricao,arquivo_path,arquivo_nome,arquivo_tamanho,link,validade,produto_slug,updated_at&publicado=is.true&secao=eq." + encodeURIComponent(secao) + "&order=categoria,titulo"),
    pedidos: () => rest("pedidos?select=id,numero,cliente_nome,cliente_cidade,cliente_uf,status,total_estimado,created_at&representante_id=eq." + eu() + "&order=created_at.desc&limit=100"),
    pedido: (id) => rest("pedidos?select=*,pedido_itens(id,descricao,embalagem,unidade,quantidade,preco_unitario),tabelas_preco(titulo),representantes(nome,email,telefone,empresa)&id=eq." + encodeURIComponent(id)).then((l) => l && l[0]),
    enviarPedido: (p) => rpc("portal_enviar_pedido", { p: p }),
    cancelarPedido: (id) => rpc("portal_cancelar_pedido", { p_id: id }),
    atualizarLead: (id, status) => rpc("portal_atualizar_lead", { p_id: id, p_status: status }),
    leads: () => rest("parceiros_leads?select=id,nome,empresa,cidade,uf,perfil,telefone,email,mensagem,status,anotacao,created_at&representante_id=eq." + eu() + "&order=created_at.desc&limit=100"),
    async baixar(deposito, caminho, nome, acao, alvo) {
      const url = await assinar(deposito, caminho, nome || "arquivo");
      if (acao) rpc("portal_registrar", { p_acao: acao, p_alvo: alvo || nome || null }).catch(() => {});
      abrirArquivo(url, nome);
    },
    registrar: (acao, alvo) => rpc("portal_registrar", { p_acao: acao, p_alvo: alvo || null }).catch(() => {}),
    // Conta
    usuario: async () => auth("user", { token: await tokenValido() }),
    async trocarSenha(atual, nova, nonce) {
      const emailConta = estado.inicio.eu.email;
      let prova;
      try { prova = await auth("token?grant_type=password", { json: { email: emailConta, password: atual } }); } catch (e) {
        if (e.codigo === "invalid_credentials" || e.codigo === "sem_sessao") throw new Falha("A senha atual não confere.", { codigo: "senha_atual" });
        throw e;
      }
      // A conferência da senha atual abriu uma sessão só para isso: ela é encerrada na hora.
      pedir(API + "/auth/v1/logout?scope=local", { method: "POST", token: prova.access_token }).catch(() => {});
      const corpo = { password: nova, current_password: atual };
      if (nonce) corpo.nonce = nonce;
      // A troca é feita pela sessão em uso, para que seja ela a única a continuar valendo depois.
      try { await auth("user", { method: "PUT", json: corpo, token: await tokenValido() }); } catch (e) {
        if (e.codigo === "reauthentication_needed") { await auth("reauthenticate", { token: await tokenValido() }); throw new Falha("Enviamos um código para o seu e-mail. Digite o código para confirmar a troca.", { codigo: "pedir_codigo" }); }
        if (e.codigo === "reauthentication_not_valid") throw new Falha("O código do e-mail não confere ou expirou.", { codigo: "pedir_codigo" });
        throw e;
      }
      // Encerra as sessões abertas em outros aparelhos; esta continua.
      await pedir(API + "/auth/v1/logout?scope=others", { method: "POST", token: await tokenValido() }).catch(() => {});
      rpc("portal_registrar", { p_acao: "senha_alterada" }).catch(() => {});
    },
    async removerEtapa() {
      const t = await tokenValido(), u = await auth("user", { token: t });
      for (const f of (u.factors || [])) await auth("factors/" + f.id, { method: "DELETE", token: t });
      rpc("portal_registrar", { p_acao: "etapa_removida" }).catch(() => {});
    },
    async sairDeTudo() { await auth("logout?scope=global", { method: "POST", json: {}, token: await tokenValido() }).catch((e) => { if (!semSessao(e)) throw e; }); },
  };
  function hoje() {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : new Date().toISOString().slice(0, 10);
  }

  /* ---------- Minha conta ---------- */
  function dialogoSenha() {
    dialogo("Alterar senha", (h, fechar) => {
      const erro = aviso("erro");
      const emailConta = estado.inicio.eu.email;
      const usuario = el("input", { type: "email", name: "username", autocomplete: "username", value: emailConta, class: "pt-so-leitor", tabindex: "-1", "aria-hidden": "true", readonly: true });
      const atual = campoSenha({ id: "pt-senha-atual", rotulo: "Senha atual", auto: "current-password" });
      const nova = campoSenha({ id: "pt-senha-nova", rotulo: "Nova senha", auto: "new-password", dica: "Pelo menos 12 caracteres." });
      const repete = campoSenha({ id: "pt-senha-repete", rotulo: "Repita a nova senha", auto: "new-password" });
      const codigo = campo({ id: "pt-senha-codigo", rotulo: "Código enviado ao seu e-mail", auto: "one-time-code", modo: "numeric", max: 8, semOpcional: true });
      codigo.caixa.hidden = true;
      return aoEnviar(el("form", { novalidate: true }, h, usuario, atual.caixa, nova.caixa, repete.caixa, codigo.caixa, erro,
        el("div", { class: "pt-acoes" }, btn("Cancelar", { cls: "linha", acao: fechar }), btn("Salvar nova senha", { tipo: "submit" }))), async () => {
        const a = avaliarSenha(nova.input.value, emailConta);
        if (!atual.input.value) { marcar(atual, "Informe a senha atual."); throw SILENCIO; }
        if (!a.ok) { marcar(nova, a.problemas[0]); throw SILENCIO; }
        if (nova.input.value !== repete.input.value) { marcar(repete, "As duas senhas precisam ser iguais."); throw SILENCIO; }
        if (nova.input.value === atual.input.value) { marcar(nova, "A nova senha precisa ser diferente da atual."); throw SILENCIO; }
        if (await senhaVazada(nova.input.value)) { marcar(nova, "Esta senha aparece em vazamentos conhecidos da internet. Escolha outra."); throw SILENCIO; }
        try { await P.dados.trocarSenha(atual.input.value, nova.input.value, codigo.caixa.hidden ? "" : codigo.input.value.trim()); } catch (e) {
          if (e.codigo === "senha_atual") { atual.input.value = ""; marcar(atual, e.message); throw SILENCIO; }
          if (e.codigo === "pedir_codigo") { codigo.caixa.hidden = false; codigo.input.focus(); }
          throw e;
        }
        fechar();
        toast("Senha alterada. As sessões em outros aparelhos foram encerradas.");
      }, erro);
    });
  }
  const telaConta = {
    titulo: "Minha conta",
    async desenhar() {
      const ini = estado.inicio, admin = ini.papel === "admin";
      const u = DEMO ? { factors: ini.etapa ? [{ status: "verified" }] : [] } : await P.dados.usuario();
      const temEtapa = (u.factors || []).some((f) => f.status === "verified");
      const linha = (rotulo, valor) => el("div", null, el("dt", { text: rotulo }), el("dd", { text: valor || "Não informado" }));
      return [cab("Minha conta", "Seus dados de acesso e a segurança da conta."),
        el("section", { class: "pt-bloco", "aria-labelledby": "pt-conta-dados" }, el("h2", { id: "pt-conta-dados", text: "Dados do cadastro" }),
          el("dl", { class: "pt-def" }, linha("Nome", ini.eu.nome), linha("E-mail de acesso", ini.eu.email), linha("Telefone", ini.eu.telefone), linha("Empresa", ini.eu.empresa),
            linha("Cidade", [ini.eu.cidade, ini.eu.uf].filter(Boolean).join(", ")), linha("Regiões atendidas", (ini.regioes || []).map((r) => r.nome).join(", "))),
          el("p", { class: "pt-dica", text: "Para corrigir os seus dados ou a sua região, fale com o comercial da DULAR." })),
        el("section", { class: "pt-bloco", "aria-labelledby": "pt-conta-senha" }, el("h2", { id: "pt-conta-senha", text: "Senha" }),
          el("p", { text: "A senha é só sua. A DULAR não tem acesso a ela e nunca vai pedir que você informe a senha por telefone, e-mail ou WhatsApp." }),
          el("div", { class: "pt-acoes" }, btn("Alterar senha", { cls: "linha", acao: () => (DEMO ? toast("Na demonstração a senha não é alterada.") : dialogoSenha()) }))),
        el("section", { class: "pt-bloco", "aria-labelledby": "pt-conta-etapa" }, el("h2", { id: "pt-conta-etapa" }, "Verificação em duas etapas ", tag(temEtapa ? "Ativada" : "Desativada", temEtapa ? "ok" : "alerta")),
          el("p", { text: temEtapa ? "Além da senha, o portal pede um código do aplicativo autenticador do seu celular." : "Recomendado: além da senha, o portal passa a pedir um código do seu celular. Mesmo que alguém descubra a senha, não entra." }),
          el("div", { class: "pt-acoes" },
            temEtapa ? (admin ? el("span", { class: "pt-dica", text: "Obrigatória para quem cuida da gestão." })
              : btn("Desativar", { cls: "perigo", acao: async () => {
                if (DEMO) { toast("Na demonstração nada é alterado."); return; }
                if (!(await confirmar("Desativar a verificação em duas etapas?", "A sua conta volta a depender só da senha.", "Desativar", true))) return;
                try { await P.dados.removerEtapa(); toast("Verificação em duas etapas desativada."); desenhar(); } catch (e) { toast(mensagem(e)); }
              } }))
              : btn("Ativar verificação em duas etapas", { acao: () => (DEMO ? toast("Na demonstração nada é alterado.") : telaCadastrarEtapa(false)) }))),
        el("section", { class: "pt-bloco", "aria-labelledby": "pt-conta-sessoes" }, el("h2", { id: "pt-conta-sessoes", text: "Sessões" }),
          el("p", { text: "O portal encerra a sessão sozinho depois de 30 minutos sem uso. Se você entrou em um aparelho que não é seu, encerre todas as sessões." }),
          el("div", { class: "pt-acoes" }, btn("Sair de todos os aparelhos", { cls: "linha", acao: async () => {
            if (DEMO) { toast("Na demonstração nada é alterado."); return; }
            if (!(await confirmar("Sair de todos os aparelhos?", "Você vai precisar entrar de novo em cada um deles, inclusive neste.", "Sair de todos"))) return;
            try { await P.dados.sairDeTudo(); } catch (e) { toast(mensagem(e)); return; }
            encerrarLocal(); telaEntrar({ tipo: "ok", texto: "Todas as sessões foram encerradas." });
          } })))];
    },
  };

  /* ---------- O que as outras partes do portal usam ---------- */
  const P = window.DULAR_PORTAL = {
    DEMO: DEMO, estado: estado, telas: { conta: telaConta }, dados: dados, aoEncerrar: aoEncerrar,
    el: el, limpar: limpar, acrescentar: acrescentar, icone: icone, moeda: moeda, data: data, tamanho: tamanho, linkSeguro: linkSeguro, hoje: hoje,
    btn: btn, ocupado: ocupado, aviso: aviso, dizer: dizer, toast: toast, campo: campo, marcar: marcar, aoEnviar: aoEnviar, dialogo: dialogo, confirmar: confirmar,
    vazio: vazio, tag: tag, cab: cab, lig: lig, ir: ir, desenhar: desenhar, mensagem: mensagem, Falha: Falha, SILENCIO: SILENCIO,
    rest: rest, rpc: rpc, funcao: funcao, enviarArquivo: enviarArquivo, removerArquivos: removerArquivos,
  };

  /* ---------- Partida ---------- */
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((ev) => window.addEventListener(ev, () => { ultimoToque = Date.now(); }, { passive: true, capture: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !sessao || DEMO) return;
    if (estado.inicio && Date.now() - ultimoToque >= OCIOSO) { sair("ocioso"); return; }
    if (sessao.expires_at - agora() < 90) renovar().catch(() => {});
    conferirSessao(60 * 1000);
  });
  window.addEventListener("hashchange", () => {
    if (DEMO) return;
    if (/(access_token|token_hash|error_code)=/.test(location.hash)) { partir(); return; }
    if (estado.inicio && (location.hash.indexOf("#/") === 0 || !location.hash)) desenhar();
  });
  document.addEventListener("keydown", (ev) => {
    const m = document.getElementById("pt-mais");
    if (ev.key !== "Escape" || !m || m.hidden) return;
    m.hidden = true;
    const b = document.querySelector('[aria-controls="pt-mais"]');
    if (b) { b.setAttribute("aria-expanded", "false"); b.focus(); }
  });
  window.addEventListener("storage", (ev) => {
    if (ev.key !== GUARDA || DEMO) return;
    if (!ev.newValue && sessao && sessao.lembrar) perderSessao();
    else if (ev.newValue && sessao && sessao.lembrar) { const n = ler(); if (n) { sessao = Object.assign({}, sessao, n); agendarRenovacao(); } }
  });
  window.addEventListener("pageshow", (ev) => { if (ev.persisted && !DEMO && estado.inicio && !ler()) perderSessao(); });

  function partir() {
    if (DEMO) {
      if (typeof window.DULAR_PORTAL_DEMO === "function") P.dados = window.DULAR_PORTAL_DEMO(P);
      telaEntrar();
      return;
    }
    if (!API || !CHAVE) { molduraAcesso("Portal em preparação", [el("p", { text: "O portal ainda não foi ligado ao banco de dados." })]); return; }
    const link = capturarLink();
    if (link && link.erro) { telaEntrar({ tipo: "alerta", texto: link.erro === "otp_expired" || link.erro === "access_denied" ? MSG_AUTH.otp_expired : "Não foi possível usar este link. Peça um novo." }); return; }
    if (link && link.token_hash) { encerrarLocal(); telaAbrirLink(link); return; }
    if (link && link.access_token) {
      try { aceitar(link, false); } catch (e) { telaEntrar(); return; }
      if (link.tipo === "invite" || link.tipo === "recovery") estado.definirSenha = link.tipo;
      iniciar();
      return;
    }
    sessao = ler();
    if (sessao) {
      let toque = 0;
      try { toque = Number(sessionStorage.getItem(TOQUE)) || 0; } catch (e) { toque = 0; }
      if (!sessao.lembrar && toque && Date.now() - toque > OCIOSO) { sair("ocioso"); return; }
      agendarRenovacao();
    }
    if (!sessao) { telaEntrar(); return; }
    molduraAcesso("Abrindo o portal", [carga()]);
    iniciar();
  }
  // As telas (portal-telas.js) são carregadas logo depois deste arquivo: a partida espera a página terminar de carregar.
  let partiu = false;
  const umaVez = () => { if (partiu) return; partiu = true; partir(); };
  if (document.readyState === "complete") umaVez(); else { document.addEventListener("DOMContentLoaded", umaVez); window.addEventListener("load", umaVez); }
})();
