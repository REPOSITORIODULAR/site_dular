/* Portal do representante DULAR: telas do representante (início, tabelas, pedido, materiais, licitação e contatos). */
(function () {
  "use strict";
  const P = window.DULAR_PORTAL;
  if (!P) return;
  const { el, btn, cab, tag, vazio, lig, aviso, moeda, data, tamanho, toast, campo, marcar, aoEnviar, dialogo, confirmar, ocupado, mensagem, SILENCIO } = P;
  const RASCUNHO = "dular.portal.rascunho";
  const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
  const ROTULOS = P.rotulos = {
    pedido: { enviado: ["Enviado", ""], recebido: ["Recebido pela DULAR", ""], em_separacao: ["Em separação", "alerta"], faturado: ["Faturado", "ok"], entregue: ["Entregue", "ok"], cancelado: ["Cancelado", "neutro"] },
    lead: { novo: ["Novo", "alerta"], em_contato: ["Em contato", ""], convertido: ["Virou cliente", "ok"], sem_interesse: ["Sem interesse", "neutro"], arquivado: ["Arquivado", "neutro"] },
  };
  const etiqueta = (grupo, valor) => { const r = (ROTULOS[grupo] || {})[valor] || [valor, "neutro"]; return tag(r[0], r[1]); };
  const normal = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const primeiroNome = (n) => String(n || "").trim().split(/\s+/)[0] || "";
  const paragrafos = (texto) => String(texto || "").split(/\n{2,}|\r?\n/).filter((t) => t.trim()).map((t) => el("p", { text: t.trim() }));
  const vigencia = (t) => (t.vigencia_fim ? "Vale de " + data(t.vigencia_inicio) + " a " + data(t.vigencia_fim) : "Vale desde " + data(t.vigencia_inicio));
  const regioesDe = (t) => (t.todas_regioes ? "Todas as regiões" : (t.tabela_preco_regioes || []).map((r) => r.regioes && r.regioes.nome).filter(Boolean).join(", "));
  const exemplo = () => (P.DEMO ? tag("Exemplo", "exemplo") : null);
  async function baixar(botao, deposito, caminho, nome, acao, alvo) {
    await ocupado(botao, async () => { try { await P.dados.baixar(deposito, caminho, nome, acao, alvo); } catch (e) { toast(mensagem(e)); } });
  }
  function busca(id, rotulo, aoMudar) {
    const c = campo({ id: id, rotulo: rotulo, tipo: "search", semOpcional: true, max: 80 });
    c.input.addEventListener("input", () => aoMudar(normal(c.input.value.trim())));
    return c.caixa;
  }

  /* ---------- Preços por volume ---------- */
  function agrupar(itens) {
    const mapa = new Map();
    (itens || []).forEach((i) => {
      const chave = i.descricao + "|" + (i.embalagem || "");
      if (!mapa.has(chave)) mapa.set(chave, { chave: chave, descricao: i.descricao, embalagem: i.embalagem || "", unidade: i.unidade_venda || "unidade", produto_slug: i.produto_slug || null, faixas: [] });
      mapa.get(chave).faixas.push({ id: i.id, min: Number(i.qtd_minima) || 1, preco: Number(i.preco) });
    });
    const lista = Array.from(mapa.values());
    lista.forEach((l) => l.faixas.sort((a, b) => a.min - b.min));
    return lista.sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR") || a.embalagem.localeCompare(b.embalagem, "pt-BR", { numeric: true }));
  }
  const faixaDe = (linha, qtd) => linha.faixas.reduce((achada, f) => (f.min <= qtd ? f : achada), null);
  const proximaFaixa = (linha, qtd) => linha.faixas.find((f) => f.min > qtd) || null;
  // "1 L" e "500 ml" não quebram de linha entre o número e a unidade.
  const junto = (t) => String(t || "").replace(/(\d) (?=[A-Za-zµ])/g, "$1\u00a0");
  const nomeLinha = (l) => l.descricao + (l.embalagem ? ", " + junto(l.embalagem) : "");
  function faixasTexto(l) {
    if (!l.faixas.length) return el("span", { class: "pt-faixas" }, "Preço confirmado pela DULAR");
    return el("span", { class: "pt-faixas" }, l.faixas.map((f) => el("span", null, f.min > 1 ? "a partir de " + f.min + ": " : (l.faixas.length > 1 ? "até " + (l.faixas[1].min - 1) + ": " : ""), el("b", { class: "pt-num", text: moeda(f.preco) }))));
  }

  /* ---------- Início ---------- */
  P.telas.inicio = {
    titulo: "Início",
    async desenhar() {
      const ini = P.estado.inicio;
      const [comunicados, pedidos, leads] = await Promise.all([P.dados.comunicados(), P.dados.pedidos(), P.dados.leads()]);
      const novos = (leads || []).filter((l) => l.status === "novo").length;
      const regioes = (ini.regioes || []).map((r) => r.nome);
      return [
        cab("Olá, " + primeiroNome(ini.eu.nome) + ".", regioes.length ? "Você atende: " + regioes.join(", ") + "." : "", btn("Fazer um pedido", { cls: "sol", icone: "pedido", acao: () => P.ir("pedido") })),
        regioes.length ? null : aviso("alerta", "O seu cadastro ainda não tem região. Sem região, as tabelas de preço não aparecem. Fale com o comercial da DULAR."),
        novos ? el("div", { class: "pt-aviso alerta" }, el("b", { text: novos === 1 ? "1 contato novo para você atender. " : novos + " contatos novos para você atender. " }), lig("leads", "Ver contatos")) : null,
        ini.etapa || ini.papel === "admin" ? null : el("div", { class: "pt-aviso" }, "Proteja a sua conta com a verificação em duas etapas. ", lig("conta", "Ativar em Minha conta")),
        el("div", { class: "pt-duas" },
          el("section", { "aria-labelledby": "pt-ini-com", class: "pt-coluna" }, el("h2", { id: "pt-ini-com", text: "Comunicados da DULAR" }),
            (comunicados || []).length ? comunicados.map((c) => el("article", { class: "pt-bloco" + (c.fixado ? " fixado" : "") },
              el("h3", null, c.titulo, " ", exemplo()), el("p", { class: "pt-quando pt-mudo pt-peq", text: data(c.publicado_em) }), paragrafos(c.corpo)))
              : vazio("Nenhum comunicado por enquanto", "As novidades da DULAR para os representantes aparecem aqui.")),
          el("section", { "aria-labelledby": "pt-ini-ped", class: "pt-coluna" }, el("h2", { id: "pt-ini-ped", text: "Seus últimos pedidos" }),
            (pedidos || []).length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, pedidos.slice(0, 4).map(linhaPedido)), lig("pedidos", "Ver todos os pedidos"))
              : vazio("Você ainda não enviou pedidos", "Monte o pedido com os preços da sua região e envie direto para a DULAR.", btn("Fazer o primeiro pedido", { cls: "linha", acao: () => P.ir("pedido") })),
            el("div", { class: "pt-acoes" }, btn("Tabelas de preço", { cls: "linha", icone: "tabelas", acao: () => P.ir("tabelas") }), btn("Materiais de venda", { cls: "linha", icone: "materiais", acao: () => P.ir("materiais") }))))];
    },
  };
  function linhaPedido(p) {
    return el("li", null,
      el("div", null, lig("pedidos/" + p.id, "Pedido nº " + p.numero, { class: "pt-item-titulo" }), el("div", { class: "pt-item-meta" }, el("span", { text: p.cliente_nome }), el("span", { text: p.cliente_cidade + ", " + p.cliente_uf }), el("span", { text: data(p.created_at) }))),
      el("div", { class: "pt-ponta" }, etiqueta("pedido", p.status), el("span", { class: "pt-num pt-peq", text: p.total_estimado === null || p.total_estimado === undefined ? "" : moeda(p.total_estimado) })));
  }

  /* ---------- Tabelas de preço ---------- */
  P.telas.tabelas = {
    titulo: "Tabelas de preço",
    async desenhar(param) {
      const tabelas = await P.dados.tabelas();
      if (param) return detalheTabela(tabelas.find((t) => t.id === param));
      return [cab("Tabelas de preço", "Preços da sua região, por volume. Só aparecem as tabelas em vigor."),
        tabelas.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, tabelas.map((t) => {
          const b = t.arquivo_path ? btn("Baixar arquivo", { cls: "linha curto", icone: "baixar" }) : null;
          if (b) b.addEventListener("click", () => baixar(b, "portal", t.arquivo_path, t.arquivo_nome || "tabela-de-precos", "baixou_tabela", t.titulo));
          return el("li", null,
            el("div", null, lig("tabelas/" + t.id, [t.titulo], { class: "pt-item-titulo" }), " ", exemplo(),
              el("div", { class: "pt-item-meta" }, el("span", { text: vigencia(t) }), el("span", { text: regioesDe(t) }), t.arquivo_tamanho ? el("span", { text: tamanho(t.arquivo_tamanho) }) : null),
              t.descricao ? el("p", { class: "pt-peq", text: t.descricao }) : null),
            el("div", { class: "pt-acoes" }, b, btn("Ver preços", { cls: "linha curto", acao: () => P.ir("tabelas/" + t.id) }), btn("Fazer pedido", { cls: "curto", acao: () => P.ir("pedido/" + t.id) })));
        })))
          : vazio("Nenhuma tabela em vigor para a sua região", "Quando a DULAR publicar uma tabela para a sua região, ela aparece aqui. Se já deveria estar, fale com o comercial.")];
    },
  };
  async function detalheTabela(t) {
    if (!t) return [lig("tabelas", [P.icone("voltar"), "Tabelas de preço"], { class: "pt-voltar" }), el("h1", { text: "Tabela não encontrada" }), vazio("Esta tabela saiu de vigência ou não vale para a sua região.", "", null)];
    const linhas = agrupar(await P.dados.itens(t.id));
    const corpo = el("tbody");
    const pintar = (filtro) => {
      P.limpar(corpo);
      const vistas = linhas.filter((l) => !filtro || normal(nomeLinha(l)).indexOf(filtro) >= 0);
      vistas.forEach((l) => corpo.appendChild(el("tr", null, el("th", { scope: "row", "data-rotulo": "Produto", text: l.descricao }), el("td", { "data-rotulo": "Embalagem", text: junto(l.embalagem) || "Padrão" }),
        el("td", { "data-rotulo": "Vendido por", text: l.unidade }), el("td", { "data-rotulo": "Preço por volume" }, faixasTexto(l)))));
      if (!vistas.length) corpo.appendChild(el("tr", null, el("td", { colspan: "4", text: "Nenhum produto com esse nome nesta tabela." })));
    };
    pintar("");
    const b = t.arquivo_path ? btn("Baixar arquivo", { cls: "linha", icone: "baixar" }) : null;
    if (b) b.addEventListener("click", () => baixar(b, "portal", t.arquivo_path, t.arquivo_nome || "tabela-de-precos", "baixou_tabela", t.titulo));
    return [lig("tabelas", [P.icone("voltar"), "Tabelas de preço"], { class: "pt-voltar" }),
      cab(t.titulo, vigencia(t) + ". " + regioesDe(t) + ".", [b, btn("Fazer pedido com esta tabela", { cls: "sol", acao: () => P.ir("pedido/" + t.id) })]),
      t.descricao ? el("p", { text: t.descricao }) : null,
      linhas.length ? [el("div", { class: "pt-filtros" }, busca("pt-busca-tabela", "Buscar produto", pintar)),
        el("div", { class: "pt-rolagem" }, el("table", { class: "pt-tabela empilha" }, el("caption", { class: "pt-so-leitor", text: "Preços de " + t.titulo }),
          el("thead", null, el("tr", null, el("th", { scope: "col", text: "Produto" }), el("th", { scope: "col", text: "Embalagem" }), el("th", { scope: "col", text: "Vendido por" }), el("th", { scope: "col", text: "Preço por volume" }))), corpo))]
        : vazio("Esta tabela está disponível só em arquivo", "Baixe o arquivo para consultar os preços. No pedido, você escolhe os produtos e a DULAR confirma os valores.")];
  }

  /* ---------- Novo pedido ---------- */
  function cpfCnpjValido(v) {
    const d = String(v).toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (/^\d{11}$/.test(d)) {
      if (/^(\d)\1+$/.test(d)) return false;
      const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
      return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
    }
    // CNPJ numérico ou alfanumérico (formato em vigor desde julho de 2026): 12 posições e 2 dígitos verificadores.
    if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || /^(.)\1+$/.test(d)) return false;
    const dv = (n) => { let s = 0, peso = 2; for (let i = n - 1; i >= 0; i--) { s += (d.charCodeAt(i) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  let rascunho = null;
  P.aoEncerrar.push(() => { rascunho = null; });
  const novoRascunho = (tabelaId) => ({ tabelaId: tabelaId || "", qtd: {}, extras: [], cliente: {}, passo: 1 });
  function lerRascunho() {
    if (rascunho || P.DEMO) return rascunho;
    try { const r = JSON.parse(sessionStorage.getItem(RASCUNHO) || "null"); if (r && typeof r === "object" && r.qtd) rascunho = Object.assign(novoRascunho(), r); } catch (e) { rascunho = null; }
    return rascunho;
  }
  function gravarRascunho() { if (P.DEMO) return; try { if (rascunho) sessionStorage.setItem(RASCUNHO, JSON.stringify(rascunho)); else sessionStorage.removeItem(RASCUNHO); } catch (e) { /* segue na memória */ } }
  const temItens = (r) => !!r && (Object.keys(r.qtd).some((k) => r.qtd[k] > 0) || r.extras.length > 0);

  P.telas.pedido = {
    titulo: "Novo pedido",
    async desenhar(param) {
      lerRascunho();
      const tabelas = await P.dados.tabelas();
      if (param && tabelas.some((t) => t.id === param) && (!rascunho || rascunho.tabelaId !== param)) {
        if (temItens(rascunho) && !(await confirmar("Trocar de tabela?", "Os itens que você já escolheu serão apagados.", "Trocar de tabela"))) { P.ir("pedido"); return carregandoTroca(); }
        rascunho = novoRascunho(param);
      }
      if (!rascunho) rascunho = novoRascunho(tabelas.length === 1 ? tabelas[0].id : "");
      if (rascunho.tabelaId && !tabelas.some((t) => t.id === rascunho.tabelaId)) rascunho = novoRascunho(tabelas.length === 1 ? tabelas[0].id : "");
      gravarRascunho();
      if (!rascunho.tabelaId && tabelas.length > 1) return escolherTabela(tabelas);
      const tabela = tabelas.find((t) => t.id === rascunho.tabelaId) || null;
      let linhas = tabela ? agrupar(await P.dados.itens(tabela.id)) : [];
      const semPreco = !linhas.length;
      if (semPreco) {
        linhas = [];
        (await P.dados.catalogo()).forEach((p) => ((p.embalagens && p.embalagens.length ? p.embalagens : [""])).forEach((emb) =>
          linhas.push({ chave: "cat|" + p.slug + "|" + emb, descricao: p.nome, embalagem: emb, unidade: "unidade", produto_slug: p.slug, faixas: [] })));
      }
      const ctx = { tabela: tabela, linhas: linhas, semPreco: semPreco, variasTabelas: tabelas.length > 1 };
      return rascunho.passo === 3 ? passoConferir(ctx) : rascunho.passo === 2 ? passoCliente(ctx) : passoItens(ctx);
    },
  };
  const carregandoTroca = () => el("p", { class: "pt-mudo", text: "Voltando ao pedido…" });
  function escolherTabela(tabelas) {
    return [cab("Novo pedido", "Com qual tabela de preços é este pedido?"),
      el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, tabelas.map((t) => el("li", null,
        el("div", null, el("span", { class: "pt-item-titulo", text: t.titulo }), " ", exemplo(), el("div", { class: "pt-item-meta" }, el("span", { text: vigencia(t) }), el("span", { text: regioesDe(t) }))),
        btn("Usar esta tabela", { cls: "curto", acao: () => P.ir("pedido/" + t.id) })))))];
  }
  const passos = (n) => el("ol", { class: "pt-passos", "aria-label": "Etapas do pedido" }, ["Itens", "Cliente", "Conferir e enviar"].map((t, k) => el("li", { "aria-current": k + 1 === n ? "step" : null, text: t })));
  function itensEscolhidos(ctx) {
    const lista = [];
    ctx.linhas.forEach((l) => {
      const q = Number(rascunho.qtd[l.chave]) || 0;
      if (q > 0) { const f = faixaDe(l, q); lista.push({ linha: l, qtd: q, faixa: f, abaixo: l.faixas.length > 0 && !f }); }
    });
    return lista;
  }
  function totais(ctx) {
    const esc = itensEscolhidos(ctx);
    return { itens: esc.length + rascunho.extras.length, total: esc.reduce((s, e) => s + (e.faixa ? e.faixa.preco * e.qtd : 0), 0), semPreco: esc.some((e) => !e.faixa) || rascunho.extras.length > 0, comPreco: esc.some((e) => e.faixa) };
  }
  function passoItens(ctx) {
    const lista = el("ul", { class: "pt-prod" });
    const barraTotal = el("b", { class: "pt-num" }), barraItens = el("span");
    const erro = aviso("erro");
    const atualizarBarra = () => {
      const t = totais(ctx);
      barraItens.textContent = t.itens === 0 ? "Nenhum item ainda" : (t.itens === 1 ? "1 item" : t.itens + " itens") + (t.semPreco && t.comPreco ? ", parte a cotar" : "");
      barraTotal.textContent = t.comPreco ? moeda(t.total) : (t.itens ? "A cotar" : moeda(0));
    };
    const pintarLinha = (l, li, precoLinha) => {
      const q = Number(rascunho.qtd[l.chave]) || 0, f = faixaDe(l, q), prox = proximaFaixa(l, q);
      li.className = q > 0 ? "tem" : "";
      P.limpar(precoLinha);
      if (q > 0 && l.faixas.length) {
        if (f) P.acrescentar(precoLinha, [el("span", { class: "pt-num", text: moeda(f.preco) + " cada" }), el("b", { class: "pt-num", text: moeda(f.preco * q) }), prox ? el("span", { class: "pt-prox", text: "Faltam " + (prox.min - q) + " para pagar " + moeda(prox.preco) + " cada" }) : null]);
        else P.acrescentar(precoLinha, el("span", { class: "pt-erro", text: "Quantidade mínima: " + l.faixas[0].min }));
      }
    };
    const montarLinha = (l) => {
      const idq = "pt-q-" + Math.random().toString(36).slice(2, 9);
      const entrada = el("input", { id: idq, type: "number", inputmode: "numeric", min: "0", max: "99999", step: "1", value: String(Number(rascunho.qtd[l.chave]) || 0), "aria-label": "Quantidade de " + nomeLinha(l) });
      const precoLinha = el("div", { class: "pt-preco-linha", "aria-live": "polite" });
      const li = el("li");
      const definir = (n) => {
        const v = Math.max(0, Math.min(99999, Math.floor(Number(n) || 0)));
        if (v > 0) rascunho.qtd[l.chave] = v; else delete rascunho.qtd[l.chave];
        entrada.value = String(v);
        gravarRascunho(); pintarLinha(l, li, precoLinha); atualizarBarra(); P.dizer(erro, "");
      };
      const minimo = l.faixas.length ? l.faixas[0].min : 1;
      P.acrescentar(li, [
        el("div", null, el("span", { class: "pt-item-titulo", text: nomeLinha(l) }), el("div", { class: "pt-item-meta" }, l.unidade && l.unidade !== "unidade" ? el("span", { text: "Vendido por " + l.unidade }) : null, faixasTexto(l))),
        el("div", { class: "pt-qtd" },
          el("button", { type: "button", "aria-label": "Diminuir " + nomeLinha(l), text: "−", onclick: () => { const q = Number(entrada.value) || 0; definir(q <= minimo ? 0 : q - 1); } }),
          entrada,
          el("button", { type: "button", "aria-label": "Aumentar " + nomeLinha(l), text: "+", onclick: () => { const q = Number(entrada.value) || 0; definir(q < minimo ? minimo : q + 1); } })),
        precoLinha]);
      entrada.addEventListener("change", () => definir(entrada.value));
      pintarLinha(l, li, precoLinha);
      return li;
    };
    const pintar = (filtro) => {
      P.limpar(lista);
      const vistas = ctx.linhas.filter((l) => !filtro || normal(nomeLinha(l)).indexOf(filtro) >= 0);
      vistas.forEach((l) => lista.appendChild(montarLinha(l)));
      if (!vistas.length) lista.appendChild(el("li", null, el("span", { class: "pt-mudo", text: "Nenhum produto com esse nome." })));
    };
    const extras = el("ul", { class: "pt-lista" });
    const pintarExtras = () => {
      P.limpar(extras);
      rascunho.extras.forEach((x, k) => extras.appendChild(el("li", null,
        el("div", null, el("span", { class: "pt-item-titulo", text: x.descricao + (x.embalagem ? ", " + x.embalagem : "") }), el("div", { class: "pt-item-meta" }, el("span", { text: "Quantidade: " + x.quantidade }), el("span", { text: "Preço a cotar" }))),
        btn("Remover", { cls: "texto curto", acao: () => { rascunho.extras.splice(k, 1); gravarRascunho(); pintarExtras(); atualizarBarra(); } }))));
      extras.hidden = !rascunho.extras.length;
    };
    const outroItem = () => dialogo("Item que não está na lista", (h, fechar) => {
      const d = campo({ id: "pt-x-desc", rotulo: "Produto", obrigatorio: true, max: 160 }), e = campo({ id: "pt-x-emb", rotulo: "Embalagem", max: 40, exemplo: "Ex.: 5 L" });
      const q = campo({ id: "pt-x-qtd", rotulo: "Quantidade", tipo: "number", obrigatorio: true, modo: "numeric", attrs: { min: "1", max: "99999" } });
      return aoEnviar(el("form", { novalidate: true }, h, el("p", { class: "pt-dica", text: "A DULAR confirma a disponibilidade e o preço deste item ao receber o pedido." }), d.caixa, e.caixa, q.caixa,
        el("div", { class: "pt-acoes" }, btn("Cancelar", { cls: "linha", acao: fechar }), btn("Adicionar ao pedido", { tipo: "submit" }))), async () => {
        const n = Math.floor(Number(q.input.value));
        if (d.input.value.trim().length < 2) { marcar(d, "Diga qual é o produto."); throw SILENCIO; }
        if (!(n >= 1 && n <= 99999)) { marcar(q, "Informe a quantidade."); throw SILENCIO; }
        rascunho.extras.push({ descricao: d.input.value.trim(), embalagem: e.input.value.trim(), quantidade: n });
        gravarRascunho(); pintarExtras(); atualizarBarra(); fechar();
      });
    });
    pintar(""); pintarExtras(); atualizarBarra();
    return [cab("Novo pedido", ctx.tabela ? ctx.tabela.titulo + ". " + vigencia(ctx.tabela) + "." : "Pedido sem tabela de preços: a DULAR confirma os valores.",
      ctx.variasTabelas ? btn("Trocar de tabela", { cls: "linha curto", acao: async () => { if (temItens(rascunho) && !(await confirmar("Trocar de tabela?", "Os itens que você já escolheu serão apagados.", "Trocar de tabela"))) return; rascunho = novoRascunho(""); gravarRascunho(); P.ir("pedido"); } }) : null),
      passos(1),
      ctx.semPreco ? aviso("", ctx.tabela ? "Esta tabela está só em arquivo. Escolha os produtos e as quantidades; a DULAR confirma os preços ao receber o pedido." : "Ainda não há tabela de preços publicada para a sua região. Você pode enviar o pedido; a DULAR confirma os preços.") : null,
      el("div", { class: "pt-filtros" }, busca("pt-busca-pedido", "Buscar produto", pintar)),
      el("div", { class: "pt-bloco" }, lista),
      el("div", { class: "pt-bloco" }, extras, el("div", { class: "pt-acoes" }, btn("Adicionar item que não está na lista", { cls: "linha", acao: outroItem }))),
      erro,
      el("div", { class: "pt-barra-pedido" }, el("div", null, barraItens, el("span", { class: "pt-so-leitor", text: " Total estimado: " }), barraTotal),
        btn("Continuar", { cls: "sol", acao: () => {
          const esc = itensEscolhidos(ctx);
          if (!esc.length && !rascunho.extras.length) { P.dizer(erro, "Escolha pelo menos um produto e a quantidade."); return; }
          const baixo = esc.find((x) => x.abaixo);
          if (baixo) { P.dizer(erro, "A quantidade mínima de " + nomeLinha(baixo.linha) + " é " + baixo.linha.faixas[0].min + "."); return; }
          rascunho.passo = 2; gravarRascunho(); P.desenhar();
        } }))];
  }
  function passoCliente() {
    const c = rascunho.cliente, erro = aviso("erro");
    const nome = campo({ id: "pt-c-nome", rotulo: "Nome ou razão social do cliente", obrigatorio: true, max: 160, valor: c.cliente_nome, auto: "organization", inteiro: true });
    const doc = campo({ id: "pt-c-doc", rotulo: "CNPJ ou CPF", max: 20, valor: c.cliente_cnpj });
    const contato = campo({ id: "pt-c-contato", rotulo: "Contato no cliente", max: 160, valor: c.cliente_contato, exemplo: "Nome e telefone de quem recebe" });
    const cidade = campo({ id: "pt-c-cidade", rotulo: "Cidade", obrigatorio: true, max: 120, valor: c.cliente_cidade, auto: "address-level2" });
    const uf = campo({ id: "pt-c-uf", rotulo: "Estado", tipo: "select", obrigatorio: true, opcoes: [["", "Escolha"]].concat(UFS.map((u) => [u, u])), valor: c.cliente_uf || P.estado.inicio.eu.uf || "", auto: "address-level1" });
    const pagamento = campo({ id: "pt-c-pag", rotulo: "Condição de pagamento combinada", max: 120, valor: c.condicao_pagamento, exemplo: "Ex.: boleto 28 dias" });
    const obs = campo({ id: "pt-c-obs", rotulo: "Observações para a DULAR", tipo: "textarea", max: 2000, valor: c.observacoes, inteiro: true, dica: "Prazo de entrega, horário de recebimento ou outro detalhe." });
    const guardar = () => { rascunho.cliente = { cliente_nome: nome.input.value.trim(), cliente_cnpj: doc.input.value.trim(), cliente_contato: contato.input.value.trim(), cliente_cidade: cidade.input.value.trim(), cliente_uf: uf.input.value, condicao_pagamento: pagamento.input.value.trim(), observacoes: obs.input.value.trim() }; gravarRascunho(); };
    const form = aoEnviar(el("form", { novalidate: true, class: "pt-bloco" }, el("div", { class: "pt-grade" }, nome.caixa, doc.caixa, contato.caixa, cidade.caixa, uf.caixa, pagamento.caixa, obs.caixa), erro,
      el("div", { class: "pt-acoes" }, btn("Voltar aos itens", { cls: "linha", acao: () => { guardar(); rascunho.passo = 1; gravarRascunho(); P.desenhar(); } }), btn("Conferir pedido", { tipo: "submit" }))), async () => {
      guardar();
      if (rascunho.cliente.cliente_nome.length < 2) { marcar(nome, "Informe o nome ou a razão social do cliente."); throw SILENCIO; }
      if (rascunho.cliente.cliente_cnpj && !cpfCnpjValido(rascunho.cliente.cliente_cnpj)) { marcar(doc, "Confira o CNPJ ou CPF: os dígitos não batem."); throw SILENCIO; }
      if (rascunho.cliente.cliente_cidade.length < 2) { marcar(cidade, "Informe a cidade do cliente."); throw SILENCIO; }
      if (!rascunho.cliente.cliente_uf) { marcar(uf, "Escolha o estado."); throw SILENCIO; }
      rascunho.passo = 3; gravarRascunho(); P.desenhar();
    }, erro);
    return [cab("Novo pedido", "Para quem é este pedido?"), passos(2), form];
  }
  function tabelaItens(linhasPedido, comTotal) {
    const total = linhasPedido.reduce((s, i) => s + (i.preco_unitario === null || i.preco_unitario === undefined ? 0 : Number(i.preco_unitario) * i.quantidade), 0);
    const algumPreco = linhasPedido.some((i) => i.preco_unitario !== null && i.preco_unitario !== undefined);
    const algumSem = linhasPedido.some((i) => i.preco_unitario === null || i.preco_unitario === undefined);
    return el("div", { class: "pt-rolagem" }, el("table", { class: "pt-tabela empilha" }, el("caption", { class: "pt-so-leitor", text: "Itens do pedido" }),
      el("thead", null, el("tr", null, el("th", { scope: "col", text: "Produto" }), el("th", { scope: "col", class: "dir", text: "Quantidade" }), el("th", { scope: "col", class: "dir", text: "Preço" }), el("th", { scope: "col", class: "dir", text: "Subtotal" }))),
      el("tbody", null, linhasPedido.map((i) => el("tr", null,
        el("th", { scope: "row", "data-rotulo": "Produto", text: i.descricao + (i.embalagem ? ", " + junto(i.embalagem) : "") }),
        el("td", { class: "dir pt-num", "data-rotulo": "Quantidade", text: String(i.quantidade) + (i.unidade && i.unidade !== "unidade" ? " × " + i.unidade : "") }),
        el("td", { class: "dir pt-num", "data-rotulo": "Preço", text: moeda(i.preco_unitario) }),
        el("td", { class: "dir pt-num", "data-rotulo": "Subtotal", text: i.preco_unitario === null || i.preco_unitario === undefined ? "a cotar" : moeda(Number(i.preco_unitario) * i.quantidade) })))),
      comTotal ? el("tfoot", null, el("tr", null, el("th", { scope: "row", colspan: "3", class: "dir", text: algumSem && algumPreco ? "Total estimado (sem os itens a cotar)" : "Total estimado" }), el("td", { class: "dir pt-num" }, el("b", { text: algumPreco ? moeda(total) : "a cotar" })))) : null));
  }
  const dadosCliente = (c) => el("dl", { class: "pt-def" }, [["Cliente", c.cliente_nome], ["CNPJ ou CPF", c.cliente_cnpj], ["Cidade", [c.cliente_cidade, c.cliente_uf].filter(Boolean).join(", ")], ["Contato", c.cliente_contato], ["Pagamento", c.condicao_pagamento], ["Observações", c.observacoes]]
    .filter((par) => par[1]).map((par) => el("div", null, el("dt", { text: par[0] }), el("dd", { text: par[1] }))));
  function passoConferir(ctx) {
    const esc = itensEscolhidos(ctx), erro = aviso("erro");
    const linhasPedido = esc.map((x) => ({ descricao: x.linha.descricao, embalagem: x.linha.embalagem, unidade: x.linha.unidade, quantidade: x.qtd, preco_unitario: x.faixa ? x.faixa.preco : null }))
      .concat(rascunho.extras.map((x) => ({ descricao: x.descricao, embalagem: x.embalagem, unidade: "unidade", quantidade: x.quantidade, preco_unitario: null })));
    const enviar = btn("Enviar pedido para a DULAR", { cls: "sol" });
    enviar.addEventListener("click", () => ocupado(enviar, async () => {
      P.dizer(erro, "");
      const corpo = Object.assign({ tabela_id: ctx.tabela ? ctx.tabela.id : null, itens: esc.map((x) => (x.linha.faixas.length ? { item_id: x.linha.faixas[0].id, quantidade: x.qtd } : { produto_slug: x.linha.produto_slug, descricao: x.linha.descricao, embalagem: x.linha.embalagem, unidade: x.linha.unidade, quantidade: x.qtd }))
        .concat(rascunho.extras.map((x) => ({ descricao: x.descricao, embalagem: x.embalagem, quantidade: x.quantidade }))) }, rascunho.cliente);
      try {
        const r = await P.dados.enviarPedido(corpo);
        rascunho = null; gravarRascunho();
        P.limpar(P.estado.miolo);
        P.acrescentar(P.estado.miolo, [el("h1", { text: "Pedido nº " + r.numero + " enviado", tabindex: "-1" }),
          aviso("ok", "A DULAR recebeu o seu pedido" + (r.total_estimado === null || r.total_estimado === undefined ? "." : ", com total estimado de " + moeda(r.total_estimado) + ".") + (r.itens_sem_preco ? " Os itens sem preço serão cotados pelo comercial." : "")),
          el("p", { text: "Você acompanha a situação em Meus pedidos. Enquanto o pedido estiver como \"Enviado\", ainda dá para cancelar por lá." }),
          el("div", { class: "pt-acoes" }, btn("Ver o pedido", { acao: () => P.ir("pedidos/" + r.id) }), btn("Fazer outro pedido", { cls: "linha", acao: () => P.ir("pedido") }))]);
        P.estado.miolo.querySelector("h1").focus();
        window.scrollTo(0, 0);
      } catch (e) { P.dizer(erro, mensagem(e)); }
    }));
    return [cab("Novo pedido", "Confira antes de enviar."), passos(3),
      el("section", { class: "pt-bloco", "aria-labelledby": "pt-conf-itens" }, el("h2", { id: "pt-conf-itens", text: "Itens" }), tabelaItens(linhasPedido, true),
        ctx.tabela ? el("p", { class: "pt-dica", text: "Preços da tabela " + ctx.tabela.titulo + ". O valor final é confirmado pela DULAR no faturamento." }) : null,
        el("div", { class: "pt-acoes" }, btn("Alterar itens", { cls: "texto", acao: () => { rascunho.passo = 1; gravarRascunho(); P.desenhar(); } }))),
      el("section", { class: "pt-bloco", "aria-labelledby": "pt-conf-cli" }, el("h2", { id: "pt-conf-cli", text: "Cliente" }), dadosCliente(rascunho.cliente),
        el("div", { class: "pt-acoes" }, btn("Alterar dados do cliente", { cls: "texto", acao: () => { rascunho.passo = 2; gravarRascunho(); P.desenhar(); } }))),
      erro, el("div", { class: "pt-acoes" }, enviar)];
  }

  /* ---------- Meus pedidos ---------- */
  P.telas.pedidos = {
    titulo: "Meus pedidos",
    async desenhar(param) {
      if (param) return detalhePedido(await P.dados.pedido(param));
      const pedidos = await P.dados.pedidos();
      return [cab("Meus pedidos", "Os pedidos que você enviou e a situação de cada um.", btn("Novo pedido", { cls: "sol", icone: "pedido", acao: () => P.ir("pedido") })),
        pedidos.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, pedidos.map(linhaPedido)))
          : vazio("Você ainda não enviou pedidos", "Monte o pedido com os preços da sua região e envie direto para a DULAR.", btn("Fazer o primeiro pedido", { cls: "linha", acao: () => P.ir("pedido") }))];
    },
  };
  function detalhePedido(p) {
    if (!p) return [lig("pedidos", [P.icone("voltar"), "Meus pedidos"], { class: "pt-voltar" }), el("h1", { text: "Pedido não encontrado" })];
    const cancelar = p.status === "enviado" ? btn("Cancelar pedido", { cls: "perigo", acao: async () => {
      if (!(await confirmar("Cancelar o pedido nº " + p.numero + "?", "A DULAR ainda não começou a atender este pedido. Depois de cancelado, não dá para reativar.", "Cancelar pedido", true))) return;
      try { await P.dados.cancelarPedido(p.id); toast("Pedido cancelado."); P.desenhar(); } catch (e) { toast(mensagem(e)); }
    } }) : null;
    return [lig("pedidos", [P.icone("voltar"), "Meus pedidos"], { class: "pt-voltar" }),
      cab("Pedido nº " + p.numero, "Enviado em " + data(p.created_at, true) + (p.tabelas_preco && p.tabelas_preco.titulo ? ". Tabela: " + p.tabelas_preco.titulo + "." : "."), cancelar),
      el("p", null, etiqueta("pedido", p.status), p.status_em ? el("span", { class: "pt-mudo pt-peq", text: "  Atualizado em " + data(p.status_em, true) }) : null),
      p.resposta ? el("div", { class: "pt-aviso" }, el("b", { text: "Recado da DULAR: " }), p.resposta) : null,
      el("section", { class: "pt-bloco", "aria-labelledby": "pt-ped-itens" }, el("h2", { id: "pt-ped-itens", text: "Itens" }), tabelaItens(p.pedido_itens || [], true)),
      el("section", { class: "pt-bloco", "aria-labelledby": "pt-ped-cli" }, el("h2", { id: "pt-ped-cli", text: "Cliente" }), dadosCliente(p))];
  }
  P.pecas = { tabelaItens: tabelaItens, dadosCliente: dadosCliente, etiqueta: etiqueta, normal: normal, busca: busca, vigencia: vigencia, regioesDe: regioesDe, baixar: baixar, UFS: UFS, paragrafos: paragrafos };

  /* ---------- Materiais de venda e documentos de licitação ---------- */
  function validade(m) {
    if (!m.validade) return null;
    const dias = Math.round((new Date(m.validade + "T12:00:00") - new Date(P.hoje() + "T12:00:00")) / 86400000);
    if (dias < 0) return tag("Vencido em " + data(m.validade), "erro");
    if (dias <= 30) return tag(dias === 0 ? "Vence hoje" : "Vence em " + dias + (dias === 1 ? " dia" : " dias"), "alerta");
    return tag("Válido até " + data(m.validade), "ok");
  }
  function telaArquivos(secao, titulo, sub, vazioTitulo, vazioTexto, rodape) {
    return {
      titulo: titulo,
      async desenhar() {
        const todos = await P.dados.materiais(secao);
        const categorias = Array.from(new Set(todos.map((m) => m.categoria)));
        let categoria = "", filtro = "";
        const lista = el("ul", { class: "pt-lista" });
        const pintar = () => {
          P.limpar(lista);
          const vistos = todos.filter((m) => (!categoria || m.categoria === categoria) && (!filtro || normal(m.titulo + " " + (m.descricao || "")).indexOf(filtro) >= 0));
          vistos.forEach((m) => {
            const link = P.linkSeguro(m.link);
            const b = m.arquivo_path ? btn("Baixar", { cls: "linha curto", icone: "baixar" }) : (link ? btn("Abrir", { cls: "linha curto", href: link, fora: true, acao: () => P.dados.registrar("abriu_link", m.titulo) }) : null);
            if (m.arquivo_path) b.addEventListener("click", () => baixar(b, "portal", m.arquivo_path, m.arquivo_nome || m.titulo, secao === "licitacao" ? "baixou_documento" : "baixou_material", m.titulo));
            if (b) b.setAttribute("aria-label", (m.arquivo_path ? "Baixar " : "Abrir ") + m.titulo);
            lista.appendChild(el("li", null,
              el("div", null, el("span", { class: "pt-item-titulo", text: m.titulo }), " ", exemplo(), " ", validade(m),
                m.descricao ? el("p", { class: "pt-peq", text: m.descricao }) : null,
                el("div", { class: "pt-item-meta" }, el("span", { text: m.categoria }), m.arquivo_tamanho ? el("span", { text: tamanho(m.arquivo_tamanho) }) : null, link && !m.arquivo_path ? el("span", { text: "Link externo" }) : null, el("span", { text: "Atualizado em " + data(m.updated_at) }))),
              b));
          });
          if (!vistos.length) lista.appendChild(el("li", null, el("span", { class: "pt-mudo", text: "Nada encontrado com esse filtro." })));
        };
        const chips = el("div", { class: "pt-chips", role: "group", "aria-label": "Filtrar por tipo" }, [["", "Todos"]].concat(categorias.map((c) => [c, c])).map((c) => el("button", { type: "button", class: "pt-chip", "aria-pressed": String(c[0] === ""), text: c[1], onclick: (ev) => {
          categoria = c[0];
          chips.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === ev.currentTarget)));
          pintar();
        } })));
        pintar();
        return [cab(titulo, sub),
          todos.length ? [el("div", { class: "pt-filtros" }, busca("pt-busca-" + secao, "Buscar", (f) => { filtro = f; pintar(); })), categorias.length > 1 ? chips : null, el("div", { class: "pt-bloco" }, lista)] : vazio(vazioTitulo, vazioTexto),
          rodape ? rodape() : null];
      },
    };
  }
  P.telas.materiais = telaArquivos("vendas", "Materiais de venda", "Catálogos, apresentações, fotos e peças de campanha para usar com os seus clientes.", "Nenhum material publicado ainda", "Os materiais de apoio da DULAR aparecem aqui assim que forem publicados.");
  P.telas.licitacao = telaArquivos("licitacao", "Licitação", "Documentos da empresa e dos produtos para montar a sua proposta. Confira a validade antes de enviar.", "Nenhum documento publicado ainda", "Certidões, registros e declarações aparecem aqui assim que forem publicados.",
    () => el("p", { class: "pt-aviso" }, "As fichas técnicas e as fichas de segurança (FDS) de cada produto ficam na ", el("a", { href: P.DEMO ? "#biblioteca-tecnica" : "/biblioteca-tecnica/", text: "Biblioteca técnica do site" }), "."));

  /* ---------- Contatos para atender ---------- */
  const soDigitos = (t) => String(t || "").replace(/\D/g, "");
  P.telas.leads = {
    titulo: "Contatos para atender",
    async desenhar() {
      const leads = await P.dados.leads();
      const proximos = { novo: [["em_contato", "Já falei com este contato"]], em_contato: [["convertido", "Virou cliente"], ["sem_interesse", "Não tem interesse"]] };
      return [cab("Contatos para atender", "Empresas que pediram contato pelo site e foram encaminhadas a você pela DULAR."),
        leads.length ? leads.map((l) => {
          const fone = soDigitos(l.telefone), emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(l.email || "");
          return el("article", { class: "pt-bloco" },
            el("h2", null, l.empresa || l.nome, " ", etiqueta("lead", l.status), " ", exemplo()),
            el("dl", { class: "pt-def" },
              el("div", null, el("dt", { text: "Contato" }), el("dd", { text: l.nome })),
              el("div", null, el("dt", { text: "Cidade" }), el("dd", { text: [l.cidade, l.uf].filter(Boolean).join(", ") })),
              el("div", null, el("dt", { text: "Telefone" }), el("dd", null, fone.length >= 10 ? el("a", { href: "tel:+55" + fone, text: l.telefone }) : (l.telefone || "Não informado"))),
              el("div", null, el("dt", { text: "E-mail" }), el("dd", null, emailOk ? el("a", { href: "mailto:" + l.email, text: l.email }) : (l.email || "Não informado"))),
              el("div", null, el("dt", { text: "Perfil" }), el("dd", { text: l.perfil || "Não informado" })),
              el("div", null, el("dt", { text: "Chegou em" }), el("dd", { text: data(l.created_at) }))),
            l.mensagem ? el("p", null, el("b", { text: "Mensagem: " }), l.mensagem) : null,
            l.anotacao ? el("p", { class: "pt-aviso" }, el("b", { text: "Recado da DULAR: " }), l.anotacao) : null,
            proximos[l.status] ? el("div", { class: "pt-acoes" }, proximos[l.status].map((par) => btn(par[1], { cls: "linha curto", acao: async () => {
              try { await P.dados.atualizarLead(l.id, par[0]); toast("Situação atualizada."); P.desenhar(); } catch (e) { toast(mensagem(e)); }
            } }))) : null);
        }) : vazio("Nenhum contato encaminhado", "Quando uma empresa da sua região pedir contato pelo site, a DULAR encaminha para você e ele aparece aqui.")];
    },
  };
})();
