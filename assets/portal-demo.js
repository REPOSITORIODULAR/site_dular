/* Portal do representante DULAR: dados de EXEMPLO para a prévia de aprovação.
   Este arquivo só entra na prévia. Nada aqui é real: nomes, clientes e preços são fictícios
   (todos os preços são R$ 10, 9 e 8 de propósito) e nada do que se faz na tela fica gravado. */
window.DULAR_PORTAL_DEMO = function (P) {
  "use strict";
  const cfg = (() => { try { return JSON.parse(document.getElementById("dular-cfg").textContent); } catch (e) { return {}; } })();
  const catalogo = (cfg.catalogo || []).map((p) => ({ slug: p.slug, nome: p.nome, embalagens: p.embalagens || [], versoes: [] }));
  const dia = (n) => new Date(Date.now() + n * 86400000).toISOString();
  const so = (iso) => iso.slice(0, 10);
  const novoId = () => "ex-" + Math.random().toString(36).slice(2, 10);
  const copia = (v) => JSON.parse(JSON.stringify(v));
  const ok = (v) => new Promise((r) => setTimeout(() => r(copia(v === undefined ? null : v)), 120));
  const semArquivo = () => { P.toast("Na demonstração os arquivos não são baixados."); return Promise.resolve(); };
  const REP = "ex-rep", ADM = "ex-adm";
  const regioes = [{ id: "ex-r1", nome: "Grande BH (exemplo)", ufs: ["MG"], ativa: true }, { id: "ex-r2", nome: "Zona da Mata (exemplo)", ufs: ["MG"], ativa: true }, { id: "ex-r3", nome: "Espírito Santo (exemplo)", ufs: ["ES"], ativa: true }];
  const representantes = [
    { id: REP, email: "representante@example.com", nome: "Representante Exemplo", telefone: "(31) 90000-0000", empresa: "Representações Exemplo Ltda", cnpj: "", cidade: "Contagem", uf: "MG", papel: "representante", ativo: true, conta: "ativa", etapa: false, eu: false, convidado_em: dia(-40), ultimo_acesso_em: dia(-1), regioes: ["ex-r1"] },
    { id: ADM, email: "gestao@example.com", nome: "Gestão Exemplo", telefone: "", empresa: "DULAR", cnpj: "", cidade: "Ribeirão das Neves", uf: "MG", papel: "admin", ativo: true, conta: "ativa", etapa: true, eu: false, convidado_em: dia(-60), ultimo_acesso_em: dia(0), regioes: [] },
    { id: "ex-rep2", email: "convidado@example.com", nome: "Convidado Exemplo", telefone: "", empresa: "", cnpj: "", cidade: "Juiz de Fora", uf: "MG", papel: "representante", ativo: true, conta: "convidado", etapa: false, eu: false, convidado_em: dia(-2), ultimo_acesso_em: null, regioes: ["ex-r2"] }];
  const tabelas = [
    { id: "ex-t1", titulo: "Tabela de exemplo com preços fictícios", descricao: "Valores inventados só para mostrar como o portal funciona.", vigencia_inicio: so(dia(-20)), vigencia_fim: so(dia(40)), todas_regioes: false, publicada: true, arquivo_path: "tabelas/exemplo.pdf", arquivo_nome: "tabela-exemplo.pdf", arquivo_tamanho: 482000, regioes: ["ex-r1"] },
    { id: "ex-t2", titulo: "Tabela de exemplo só em arquivo", descricao: "", vigencia_inicio: so(dia(-5)), vigencia_fim: null, todas_regioes: true, publicada: true, arquivo_path: "tabelas/exemplo2.xlsx", arquivo_nome: "tabela-exemplo.xlsx", arquivo_tamanho: 96000, regioes: [] }];
  const itens = { "ex-t1": [], "ex-t2": [] };
  catalogo.slice(0, 9).forEach((p) => (p.embalagens.length ? p.embalagens : [""]).forEach((emb) => [[1, 10], [50, 9], [200, 8]].forEach((f) =>
    itens["ex-t1"].push({ id: novoId(), produto_slug: p.slug, descricao: p.nome, embalagem: emb, unidade_venda: "unidade", qtd_minima: f[0], preco: f[1] }))));
  const materiais = [
    { id: "ex-m1", secao: "vendas", categoria: "Catálogo", titulo: "Catálogo de produtos (exemplo)", descricao: "Todas as linhas, com embalagens.", arquivo_path: "vendas/ex1.pdf", arquivo_nome: "catalogo-exemplo.pdf", arquivo_tamanho: 5200000, link: null, validade: null, produto_slug: null, publicado: true, updated_at: dia(-12) },
    { id: "ex-m2", secao: "vendas", categoria: "Apresentação", titulo: "Apresentação comercial (exemplo)", descricao: "", arquivo_path: "vendas/ex2.pptx", arquivo_nome: "apresentacao-exemplo.pptx", arquivo_tamanho: 8400000, link: null, validade: null, produto_slug: null, publicado: true, updated_at: dia(-30) },
    { id: "ex-m3", secao: "vendas", categoria: "Campanha", titulo: "Peças da campanha de verão (exemplo)", descricao: "Cartazes e imagens para redes sociais.", arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null, link: "https://example.com/campanha", validade: null, produto_slug: null, publicado: true, updated_at: dia(-3) },
    { id: "ex-m4", secao: "licitacao", categoria: "Empresa", titulo: "Cartão CNPJ (exemplo)", descricao: "", arquivo_path: "licitacao/ex4.pdf", arquivo_nome: "cnpj-exemplo.pdf", arquivo_tamanho: 120000, link: null, validade: null, produto_slug: null, publicado: true, updated_at: dia(-50) },
    { id: "ex-m5", secao: "licitacao", categoria: "Certidões", titulo: "Certidão negativa federal (exemplo)", descricao: "", arquivo_path: "licitacao/ex5.pdf", arquivo_nome: "certidao-exemplo.pdf", arquivo_tamanho: 88000, link: null, validade: so(dia(18)), produto_slug: null, publicado: true, updated_at: dia(-20) },
    { id: "ex-m6", secao: "licitacao", categoria: "Certidões", titulo: "Alvará sanitário (exemplo)", descricao: "", arquivo_path: "licitacao/ex6.pdf", arquivo_nome: "alvara-exemplo.pdf", arquivo_tamanho: 240000, link: null, validade: so(dia(210)), produto_slug: null, publicado: true, updated_at: dia(-90) }];
  const comunicados = [
    { id: "ex-c1", titulo: "Bem-vindo ao portal (exemplo)", corpo: "Aqui você encontra as tabelas de preço da sua região, envia pedidos e baixa materiais.\nQualquer dúvida, fale com o comercial.", fixado: true, publicado: true, publicado_em: dia(-15), created_at: dia(-15) },
    { id: "ex-c2", titulo: "Tabela nova no mês que vem (exemplo)", corpo: "Texto de exemplo de um comunicado da DULAR para os representantes.", fixado: false, publicado: true, publicado_em: dia(-2), created_at: dia(-2) }];
  const itemPedido = (desc, emb, q, preco) => ({ id: novoId(), descricao: desc, embalagem: emb, unidade: "unidade", quantidade: q, preco_unitario: preco });
  const p0 = catalogo[0] || { nome: "Produto exemplo", embalagens: ["1 L"] }, p1 = catalogo[1] || p0;
  const pedidos = [
    { id: "ex-p3", numero: 1003, representante_id: REP, tabela_id: "ex-t1", cliente_nome: "Mercado Exemplo Ltda", cliente_cnpj: "", cliente_cidade: "Contagem", cliente_uf: "MG", cliente_contato: "Compras, (31) 3000-0000", condicao_pagamento: "Boleto 28 dias", observacoes: "Entregar pela manhã.", status: "enviado", resposta: null, total_estimado: 1100, status_em: null, created_at: dia(-1), pedido_itens: [itemPedido(p0.nome, p0.embalagens[0], 60, 9), itemPedido(p1.nome, p1.embalagens[0], 56, 10)] },
    { id: "ex-p2", numero: 1002, representante_id: REP, tabela_id: "ex-t1", cliente_nome: "Distribuidora Modelo", cliente_cnpj: "", cliente_cidade: "Betim", cliente_uf: "MG", cliente_contato: "", condicao_pagamento: "", observacoes: "", status: "em_separacao", resposta: "Sai para entrega na quinta-feira.", total_estimado: 1600, status_em: dia(-3), created_at: dia(-6), pedido_itens: [itemPedido(p0.nome, p0.embalagens[0], 200, 8)] },
    { id: "ex-p1", numero: 1001, representante_id: REP, tabela_id: "ex-t1", cliente_nome: "Supermercado Fictício", cliente_cnpj: "", cliente_cidade: "Belo Horizonte", cliente_uf: "MG", cliente_contato: "", condicao_pagamento: "", observacoes: "", status: "entregue", resposta: null, total_estimado: 500, status_em: dia(-20), created_at: dia(-28), pedido_itens: [itemPedido(p1.nome, p1.embalagens[0], 50, 10)] }];
  const leads = [
    { id: "ex-l1", nome: "Contato Exemplo", empresa: "Atacado Exemplo", cnpj: "", cidade: "Contagem", uf: "MG", perfil: "Atacadista", telefone: "(31) 90000-0001", email: "compras@example.com", mensagem: "Quero a tabela para revenda.", origem: "", status: "novo", anotacao: "Pediu retorno nesta semana.", representante_id: REP, created_at: dia(-1) },
    { id: "ex-l2", nome: "Outra Pessoa Exemplo", empresa: "Rede Modelo de Mercados", cnpj: "", cidade: "Betim", uf: "MG", perfil: "Rede de supermercados", telefone: "(31) 90000-0002", email: "contato@example.com", mensagem: "", origem: "", status: "em_contato", anotacao: "", representante_id: REP, created_at: dia(-9) },
    { id: "ex-l3", nome: "Terceiro Exemplo", empresa: "Distribuidora Capixaba Exemplo", cnpj: "", cidade: "Vitória", uf: "ES", perfil: "Distribuidor", telefone: "(27) 90000-0003", email: "es@example.com", mensagem: "Atendem o Espírito Santo?", origem: "source=exemplo", status: "novo", anotacao: "", representante_id: null, created_at: dia(0) }];
  const contatos = [{ id: "ex-a1", motivo: "SAC", nome: "Consumidor Exemplo", email: "pessoa@example.com", telefone: "(31) 90000-0004", empresa: "", cidade: "Belo Horizonte", uf: "MG", produto: p0.nome, lote: "", validade: "", mensagem: "Mensagem de exemplo enviada pelo formulário de contato.", status: "novo", anotacao: "", created_at: dia(0) }];
  const candidaturas = [{ id: "ex-k1", nome: "Candidato Exemplo", email: "candidato@example.com", telefone: "(31) 90000-0005", cidade: "Ribeirão das Neves", uf: "MG", area: "Produção", mensagem: "", curriculo_arquivo: "site/exemplo.pdf", curriculo_link: null, status: "novo", anotacao: "", created_at: dia(-2) }];
  const registros = [{ id: 3, acao: "baixou_tabela", alvo: "Tabela de exemplo com preços fictícios", created_at: dia(-1), representantes: { nome: "Representante Exemplo" } }, { id: 2, acao: "acesso", alvo: null, created_at: dia(-1), representantes: { nome: "Representante Exemplo" } }, { id: 1, acao: "gestao_convite", alvo: "convidado@example.com", created_at: dia(-2), representantes: { nome: "Convidado Exemplo" } }];
  const atendimento = { contatos: contatos, parceiros_leads: leads, candidaturas: candidaturas };
  let numero = 1003, perfilAtual = "representante";
  const nomeRegiao = (id) => (regioes.find((r) => r.id === id) || {}).nome;
  const comRegioes = (t) => Object.assign({}, t, { tabela_preco_regioes: t.regioes.map((r) => ({ regiao_id: r, regioes: { nome: nomeRegiao(r) } })), tabela_preco_itens: [{ count: (itens[t.id] || []).length }] });
  const nomeRep = (id) => (representantes.find((r) => r.id === id) || {}).nome;
  const achar = (lista, id) => lista.find((x) => x.id === id);
  function gravar(lista, dados, id, extra) {
    if (id) { Object.assign(achar(lista, id), dados); return achar(lista, id); }
    const novo = Object.assign({ id: novoId(), created_at: dia(0), updated_at: dia(0) }, extra || {}, dados);
    lista.unshift(novo);
    return novo;
  }
  const tirar = (lista, id) => { const k = lista.findIndex((x) => x.id === id); if (k >= 0) lista.splice(k, 1); };

  return {
    inicioDemo(perfil) {
      perfilAtual = perfil;
      const r = achar(representantes, perfil === "admin" ? ADM : REP);
      representantes.forEach((x) => { x.eu = x.id === r.id; });
      return { situacao: "ok", papel: r.papel, etapa: r.etapa, aal: r.etapa ? "aal2" : "aal1", eu: copia(r), regioes: r.regioes.map((id) => ({ id: id, nome: nomeRegiao(id) })) };
    },
    comunicados: () => ok(comunicados.filter((c) => c.publicado).sort((a, b) => Number(b.fixado) - Number(a.fixado))),
    tabelas: () => ok(tabelas.filter((t) => t.publicada && (perfilAtual === "admin" || t.todas_regioes || t.regioes.indexOf("ex-r1") >= 0)).map(comRegioes)),
    itens: (id) => ok(itens[id] || []),
    catalogo: () => ok(catalogo),
    materiais: (secao) => ok(materiais.filter((m) => m.secao === secao && m.publicado)),
    pedidos: () => ok(pedidos.filter((p) => p.representante_id === REP)),
    pedido: (id) => { const p = achar(pedidos, id); return ok(p ? Object.assign({}, p, { tabelas_preco: { titulo: (achar(tabelas, p.tabela_id) || {}).titulo }, representantes: achar(representantes, p.representante_id) }) : null); },
    enviarPedido(corpo) {
      let total = 0, comPreco = 0;
      const linhas = corpo.itens.map((i) => {
        const base = i.item_id ? achar(itens[corpo.tabela_id] || [], i.item_id) : null;
        if (!base) return itemPedido(i.descricao, i.embalagem || "", i.quantidade, null);
        const faixa = (itens[corpo.tabela_id] || []).filter((x) => x.descricao === base.descricao && x.embalagem === base.embalagem && x.qtd_minima <= i.quantidade).sort((a, b) => b.qtd_minima - a.qtd_minima)[0];
        total += faixa.preco * i.quantidade; comPreco += 1;
        return itemPedido(base.descricao, base.embalagem, i.quantidade, faixa.preco);
      });
      numero += 1;
      const p = Object.assign({ id: novoId(), numero: numero, representante_id: REP, status: "enviado", resposta: null, total_estimado: comPreco ? total : null, status_em: null, created_at: dia(0), pedido_itens: linhas }, corpo);
      delete p.itens;
      pedidos.unshift(p);
      return ok({ id: p.id, numero: p.numero, total_estimado: p.total_estimado, itens_sem_preco: linhas.length - comPreco });
    },
    cancelarPedido: (id) => { achar(pedidos, id).status = "cancelado"; return ok(); },
    leads: () => ok(leads.filter((l) => l.representante_id === REP)),
    atualizarLead: (id, status) => { achar(leads, id).status = status; return ok(); },
    baixar: semArquivo,
    registrar: () => Promise.resolve(),
    g: {
      resumo: () => ok({ pedidos: pedidos.filter((p) => p.status === "enviado").length, contatos: contatos.filter((c) => c.status === "novo").length, leads: leads.filter((l) => l.status === "novo").length,
        candidaturas: candidaturas.filter((c) => c.status === "novo").length, representantes: representantes.filter((r) => r.ativo && r.papel === "representante").length, documentos_vencendo: materiais.filter((m) => m.validade && m.validade <= so(dia(30))).length }),
      pedidos: (status) => ok(pedidos.filter((p) => !status || p.status === status).map((p) => Object.assign({}, p, { representantes: { nome: nomeRep(p.representante_id) } }))),
      statusPedido: (id, status, resposta) => { Object.assign(achar(pedidos, id), { status: status, resposta: resposta || null, status_em: dia(0) }); return ok(); },
      representantes: () => ok(representantes),
      salvarRepresentante: (r) => ok(gravar(representantes, r, r.id, { conta: "sem_convite", etapa: false, eu: false, convidado_em: null, ultimo_acesso_em: null }).id),
      convidar: (id) => { Object.assign(achar(representantes, id), { conta: "convidado", convidado_em: dia(0) }); return ok(); },
      encerrarSessoes: () => ok(), redefinirEtapa: (id) => { achar(representantes, id).etapa = false; return ok(); },
      removerRepresentante: (id) => { tirar(representantes, id); return ok(); },
      regioes: () => ok(regioes),
      salvarRegiao: (r) => ok(gravar(regioes, { nome: r.nome, ufs: r.ufs, ativa: r.ativa }, r.id)),
      removerRegiao: (id) => { tirar(regioes, id); return ok(); },
      tabelas: () => ok(tabelas.map(comRegioes)),
      salvarTabela(t, regs, arquivo) {
        const dados = { titulo: t.titulo, descricao: t.descricao, vigencia_inicio: t.vigencia_inicio, vigencia_fim: t.vigencia_fim || null, todas_regioes: !!t.todas_regioes, publicada: !!t.publicada, regioes: regs };
        if (arquivo) Object.assign(dados, { arquivo_path: "tabelas/exemplo", arquivo_nome: arquivo.name, arquivo_tamanho: arquivo.size });
        const linha = gravar(tabelas, dados, t.id, { arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null });
        if (!itens[linha.id]) itens[linha.id] = [];
        return ok(linha);
      },
      removerTabela: (t) => { tirar(tabelas, t.id); return ok(); },
      itens: (id) => ok(itens[id] || []),
      substituirItens: (id, novos) => { itens[id] = novos.map((i) => Object.assign({ id: novoId() }, i)); return ok(novos.length); },
      materiais: () => ok(materiais),
      salvarMaterial(m, arquivo) {
        const dados = { secao: m.secao, categoria: m.categoria, titulo: m.titulo, descricao: m.descricao, link: m.link || null, validade: m.validade || null, produto_slug: m.produto_slug || null, publicado: !!m.publicado, updated_at: dia(0) };
        if (arquivo) Object.assign(dados, { arquivo_path: m.secao + "/exemplo", arquivo_nome: arquivo.name, arquivo_tamanho: arquivo.size });
        return ok(gravar(materiais, dados, m.id, { arquivo_path: null, arquivo_nome: null, arquivo_tamanho: null }));
      },
      removerMaterial: (m) => { tirar(materiais, m.id); return ok(); },
      comunicados: () => ok(comunicados),
      salvarComunicado: (c) => ok(gravar(comunicados, { titulo: c.titulo, corpo: c.corpo, fixado: !!c.fixado, publicado: !!c.publicado, publicado_em: c.publicado ? dia(0) : null }, c.id)),
      removerComunicado: (id) => { tirar(comunicados, id); return ok(); },
      atendimento: (tipo) => ok(atendimento[tipo].map((l) => (tipo === "parceiros_leads" && l.representante_id ? Object.assign({}, l, { representantes: { nome: nomeRep(l.representante_id) } }) : l))),
      atender: (tipo, id, campos) => { Object.assign(achar(atendimento[tipo], id), campos); return ok(); },
      apagarAtendimento: (tipo, linha) => { tirar(atendimento[tipo], linha.id); return ok(); },
      abrirCurriculo: semArquivo,
      registros: () => ok(registros),
      catalogo: () => ok(catalogo),
    },
  };
};
