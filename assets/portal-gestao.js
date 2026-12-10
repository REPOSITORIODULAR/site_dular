/* Portal do representante DULAR: telas da gestão (só para quem tem o papel de gestor e passou pela verificação em duas etapas).
   Este arquivo só é carregado para gestores. As regras valem no banco: sem o papel, nenhuma destas consultas devolve dados. */
(function () {
  "use strict";
  const P = window.DULAR_PORTAL;
  if (!P) return;
  const { el, btn, cab, tag, vazio, lig, aviso, moeda, data, tamanho, toast, campo, marcar, aoEnviar, dialogo, confirmar, ocupado, mensagem, SILENCIO, Falha } = P;
  const { tabelaItens, dadosCliente, etiqueta, normal, vigencia, baixar, UFS, paragrafos } = P.pecas;
  const g = () => P.dados.g;
  const definicoes = (pares) => el("dl", { class: "pt-def" }, pares.filter((par) => par[1]).map((par) => el("div", null, el("dt", { text: par[0] }), el("dd", { text: String(par[1]) }))));
  const EXT_TABELA = ["pdf", "xlsx", "xls", "csv"];
  const EXT_MATERIAL = ["pdf", "xlsx", "xls", "csv", "docx", "doc", "pptx", "ppt", "jpg", "jpeg", "png", "webp", "zip"];
  const LIMITE = 50 * 1024 * 1024;
  const ATENDIMENTO = {
    contatos: { titulo: "Contatos e SAC", status: { novo: ["Novo", "alerta"], em_atendimento: ["Em atendimento", ""], resolvido: ["Resolvido", "ok"], arquivado: ["Arquivado", "neutro"] } },
    parceiros_leads: { titulo: "Seja distribuidor", status: P.rotulos.lead },
    candidaturas: { titulo: "Trabalhe Conosco", status: { novo: ["Novo", "alerta"], em_analise: ["Em análise", ""], entrevista: ["Entrevista", ""], aprovado: ["Aprovado", "ok"], arquivado: ["Arquivado", "neutro"] } },
  };
  const ACOES = { acesso: "Entrou no portal", saiu: "Saiu", baixou_tabela: "Baixou tabela de preços", baixou_material: "Baixou material", baixou_documento: "Baixou documento de licitação", abriu_link: "Abriu link", senha_alterada: "Alterou a senha",
    etapa_ativada: "Ativou a verificação em duas etapas", etapa_removida: "Desativou a verificação em duas etapas", gestao_cadastro: "Gestão: salvou cadastro", gestao_convite: "Gestão: enviou convite", gestao_sessoes: "Gestão: encerrou sessões",
    gestao_etapa: "Gestão: redefiniu verificação", gestao_remocao: "Gestão: removeu cadastro", rotina_retencao: "Rotina: apagou currículos vencidos" };
  const uuid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));
  const extensao = (nome) => (String(nome).toLowerCase().match(/\.([a-z0-9]{2,5})$/) || [])[1] || "";
  function conferirArquivo(arquivo, permitidas) {
    if (!arquivo) return null;
    const ext = extensao(arquivo.name);
    if (permitidas.indexOf(ext) < 0) throw new Falha("Formato não aceito. Use: " + permitidas.join(", ") + ".");
    if (arquivo.size > LIMITE) throw new Falha("O arquivo passa de 50 MB.");
    if (arquivo.size === 0) throw new Falha("O arquivo está vazio.");
    return ext;
  }

  /* ---------- Banco ---------- */
  const salvar = (tabela, linha, id) => P.rest(tabela + (id ? "?id=eq." + encodeURIComponent(id) : ""), { method: id ? "PATCH" : "POST", json: linha, headers: { Prefer: "return=representation" } }).then((l) => (Array.isArray(l) ? l[0] : l));
  const apagar = (tabela, id) => P.rest(tabela + "?id=eq." + encodeURIComponent(id), { method: "DELETE", headers: { Prefer: "return=minimal" } });
  async function comArquivo(pasta, arquivo, permitidas, antigo, gravar) {
    const ext = conferirArquivo(arquivo, permitidas);
    let novo = null;
    if (arquivo) novo = await P.enviarArquivo("portal", pasta + "/" + uuid() + "." + ext, arquivo);
    try {
      const linha = await gravar(novo ? { arquivo_path: novo, arquivo_nome: arquivo.name.slice(0, 200), arquivo_tamanho: arquivo.size, arquivo_tipo: arquivo.type || null } : {});
      if (novo && antigo) P.removerArquivos("portal", [antigo]).catch(() => {});
      return linha;
    } catch (e) { if (novo) P.removerArquivos("portal", [novo]).catch(() => {}); throw e; }
  }
  if (!P.DEMO) P.dados.g = {
    resumo: () => P.rpc("gestao_resumo"),
    pedidos: (status) => P.rest("pedidos?select=id,numero,cliente_nome,cliente_cidade,cliente_uf,status,total_estimado,created_at,representantes(nome)" + (status ? "&status=eq." + encodeURIComponent(status) : "") + "&order=created_at.desc&limit=200"),
    statusPedido: (id, status, resposta) => salvar("pedidos", { status: status, resposta: resposta || null }, id),
    representantes: () => P.rpc("gestao_representantes"),
    salvarRepresentante: (r) => P.rpc("gestao_salvar_representante", { p: r }),
    convidar: (id) => P.funcao("portal-convite", { id: id }),
    encerrarSessoes: (id) => P.rpc("gestao_encerrar_sessoes", { p_id: id }),
    redefinirEtapa: (id) => P.rpc("gestao_redefinir_etapa", { p_id: id }),
    removerRepresentante: (id) => P.rpc("gestao_remover_representante", { p_id: id }),
    regioes: () => P.rest("regioes?select=id,nome,ufs,ativa&order=nome"),
    salvarRegiao: (r) => salvar("regioes", { nome: r.nome, ufs: r.ufs, ativa: r.ativa }, r.id),
    removerRegiao: (id) => apagar("regioes", id),
    tabelas: () => P.rest("tabelas_preco?select=id,titulo,descricao,vigencia_inicio,vigencia_fim,todas_regioes,publicada,arquivo_path,arquivo_nome,arquivo_tamanho,tabela_preco_regioes(regiao_id,regioes(nome)),tabela_preco_itens(count)&order=created_at.desc"),
    async salvarTabela(t, regioes, arquivo) {
      const linha = await comArquivo("tabelas", arquivo, EXT_TABELA, t.arquivo_path, (arq) => {
        const corpo = Object.assign({ titulo: t.titulo, descricao: t.descricao || null, vigencia_inicio: t.vigencia_inicio, vigencia_fim: t.vigencia_fim || null, todas_regioes: !!t.todas_regioes, publicada: !!t.publicada }, arq);
        delete corpo.arquivo_tipo;
        return salvar("tabelas_preco", corpo, t.id);
      });
      await P.rest("tabela_preco_regioes?tabela_id=eq." + linha.id, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      if (regioes.length) await P.rest("tabela_preco_regioes", { method: "POST", json: regioes.map((r) => ({ tabela_id: linha.id, regiao_id: r })), headers: { Prefer: "return=minimal" } });
      return linha;
    },
    async removerTabela(t) { await apagar("tabelas_preco", t.id); if (t.arquivo_path) P.removerArquivos("portal", [t.arquivo_path]).catch(() => {}); },
    itens: (id) => P.dados.itens(id),
    substituirItens: (id, itens) => P.rpc("gestao_substituir_itens", { p_tabela: id, p_itens: itens }),
    materiais: () => P.rest("materiais?select=id,secao,categoria,titulo,descricao,arquivo_path,arquivo_nome,arquivo_tamanho,link,validade,produto_slug,publicado,updated_at&order=secao,categoria,titulo"),
    salvarMaterial: (m, arquivo) => comArquivo(m.secao, arquivo, EXT_MATERIAL, m.arquivo_path, (arq) => salvar("materiais", Object.assign({ secao: m.secao, categoria: m.categoria, titulo: m.titulo, descricao: m.descricao || null, link: m.link || null, validade: m.validade || null, produto_slug: m.produto_slug || null, publicado: !!m.publicado }, arq), m.id)),
    async removerMaterial(m) { await apagar("materiais", m.id); if (m.arquivo_path) P.removerArquivos("portal", [m.arquivo_path]).catch(() => {}); },
    comunicados: () => P.rest("comunicados?select=id,titulo,corpo,fixado,publicado,publicado_em,created_at&order=created_at.desc"),
    salvarComunicado: (c) => salvar("comunicados", { titulo: c.titulo, corpo: c.corpo, fixado: !!c.fixado, publicado: !!c.publicado }, c.id),
    removerComunicado: (id) => apagar("comunicados", id),
    atendimento: (tipo) => P.rest(tipo + "?select=*" + (tipo === "parceiros_leads" ? ",representantes(nome)" : "") + "&order=created_at.desc&limit=300"),
    atender: (tipo, id, campos) => salvar(tipo, campos, id),
    async apagarAtendimento(tipo, linha) {
      if (tipo === "candidaturas" && linha.curriculo_arquivo) await P.removerArquivos("curriculos", [linha.curriculo_arquivo]);
      await apagar(tipo, linha.id);
    },
    abrirCurriculo: (linha) => P.dados.baixar("curriculos", linha.curriculo_arquivo, "curriculo-" + normal(linha.nome).replace(/[^a-z0-9]+/g, "-") + "." + (extensao(linha.curriculo_arquivo) || "pdf")),
    registros: () => P.rest("portal_registros?select=id,acao,alvo,created_at,representantes(nome)&order=created_at.desc&limit=200"),
    catalogo: () => P.dados.catalogo(),
  };

  /* ---------- Formulário em diálogo ---------- */
  function formulario(titulo, defs, valores, aoSalvar, op) {
    op = op || {};
    return dialogo(titulo, (h, fechar) => {
      const erro = aviso("erro"), ctrl = {}, grade = el("div", { class: "pt-grade" });
      defs.forEach((d) => {
        const id = "pt-f-" + d.nome, v = valores && valores[d.nome] !== undefined && valores[d.nome] !== null ? valores[d.nome] : d.padrao;
        if (d.tipo === "checkbox") {
          const i = el("input", { type: "checkbox", id: id });
          i.checked = !!v;
          ctrl[d.nome] = { ler: () => i.checked };
          grade.appendChild(el("label", { class: "pt-marca-opcao inteiro", for: id }, i, el("span", null, d.rotulo, d.dica ? el("span", { class: "pt-dica pt-em-linha", text: d.dica }) : null)));
        } else if (d.tipo === "multi") {
          const marcados = Array.isArray(v) ? v : [];
          const caixas = d.opcoes.map((o, k) => { const i = el("input", { type: "checkbox", id: id + "-" + k, value: o[0] }); i.checked = marcados.indexOf(o[0]) >= 0; return i; });
          ctrl[d.nome] = { ler: () => caixas.filter((i) => i.checked).map((i) => i.value) };
          grade.appendChild(el("fieldset", { class: "pt-grupo inteiro" }, el("legend", { class: "pt-rotulo", text: d.rotulo }), d.dica ? el("p", { class: "pt-dica", text: d.dica }) : null,
            d.opcoes.length ? el("div", { class: "pt-marcas" }, caixas.map((i, k) => el("label", { class: "pt-marca-opcao", for: i.id }, i, el("span", { text: d.opcoes[k][1] })))) : el("p", { class: "pt-dica", text: d.vazio || "Nada para escolher ainda." })));
        } else {
          const c = campo({ id: id, rotulo: d.rotulo, tipo: d.tipo, obrigatorio: d.obrigatorio, opcoes: d.opcoes, dica: d.dica, max: d.max, valor: d.tipo === "file" ? undefined : (v === undefined ? "" : v), inteiro: d.inteiro, exemplo: d.exemplo, attrs: d.attrs, modo: d.modo });
          ctrl[d.nome] = { c: c, ler: () => (d.tipo === "file" ? (c.input.files && c.input.files[0]) || null : c.input.value.trim()) };
          grade.appendChild(c.caixa);
        }
      });
      return aoEnviar(el("form", { novalidate: true }, h, op.intro ? el("p", { class: "pt-dica", text: op.intro }) : null, grade, erro,
        el("div", { class: "pt-acoes" }, op.extra ? op.extra(fechar) : null, btn("Cancelar", { cls: "linha", acao: fechar }), btn(op.rotuloSalvar || "Salvar", { tipo: "submit" }))), async () => {
        const lidos = {};
        for (const d of defs) {
          lidos[d.nome] = ctrl[d.nome].ler();
          if (d.obrigatorio && ctrl[d.nome].c && (lidos[d.nome] === "" || lidos[d.nome] === null)) { marcar(ctrl[d.nome].c, d.falta || "Preencha este campo."); throw SILENCIO; }
        }
        await aoSalvar(lidos, ctrl);
        fechar();
        P.desenhar();
      }, erro);
    }, { largo: op.largo });
  }
  async function agir(pergunta, tarefa, feito) {
    if (pergunta && !(await confirmar(pergunta[0], pergunta[1], pergunta[2], pergunta[3]))) return;
    try { await tarefa(); if (feito) toast(feito); P.desenhar(); } catch (e) { toast(mensagem(e)); }
  }
  const filtros = (opcoes, atual, aoEscolher) => el("div", { class: "pt-chips", role: "group", "aria-label": "Filtrar" }, opcoes.map((o) => el("button", { type: "button", class: "pt-chip", "aria-pressed": String(o[0] === atual), text: o[1], onclick: () => aoEscolher(o[0]) })));

  /* ---------- Painel ---------- */
  P.telas.gestao = {
    titulo: "Painel da gestão",
    async desenhar() {
      const r = await g().resumo();
      const num = (rota, valor, rotulo) => lig(rota, [el("b", { class: "pt-num", text: String(valor || 0) }), el("span", { text: rotulo })]);
      return [cab("Painel da gestão", "O que chegou e o que precisa de atenção."),
        el("div", { class: "pt-resumo-nums" }, num("gestao-pedidos", r.pedidos, "Pedidos aguardando recebimento"), num("gestao-atendimento/contatos", r.contatos, "Contatos novos do site"), num("gestao-atendimento/parceiros_leads", r.leads, "Pedidos novos de distribuidor"),
          num("gestao-atendimento/candidaturas", r.candidaturas, "Currículos novos"), num("gestao-representantes", r.representantes, "Representantes com acesso"), num("gestao-materiais", r.documentos_vencendo, "Documentos vencidos ou vencendo em 30 dias")),
        el("section", { class: "pt-bloco", "aria-labelledby": "pt-g-passos" }, el("h2", { id: "pt-g-passos", text: "Para o portal funcionar" }),
          el("ol", { class: "pt-passos-texto" },
            el("li", null, lig("gestao-regioes", "Crie as regiões"), " de venda (por exemplo, Grande BH e Espírito Santo)."),
            el("li", null, lig("gestao-representantes", "Cadastre os representantes"), ", ligue cada um às suas regiões e envie o convite."),
            el("li", null, lig("gestao-tabelas", "Publique as tabelas de preço"), " de cada região, com a vigência."),
            el("li", null, lig("gestao-materiais", "Publique os materiais de venda e os documentos de licitação"), ".")))];
    },
  };

  /* ---------- Pedidos ---------- */
  P.telas["gestao-pedidos"] = {
    titulo: "Pedidos",
    async desenhar(param) {
      if (param && param.indexOf("s:") !== 0) return detalhe(await P.dados.pedido(param));
      const status = param ? param.slice(2) : "";
      const pedidos = await g().pedidos(status);
      return [cab("Pedidos", "Todos os pedidos enviados pelos representantes."),
        filtros([["", "Todos"]].concat(Object.keys(P.rotulos.pedido).map((k) => [k, P.rotulos.pedido[k][0]])), status, (s) => P.ir("gestao-pedidos" + (s ? "/s:" + s : ""))),
        pedidos.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, pedidos.map((p) => el("li", null,
          el("div", null, lig("gestao-pedidos/" + p.id, "Pedido nº " + p.numero, { class: "pt-item-titulo" }),
            el("div", { class: "pt-item-meta" }, el("span", { text: p.cliente_nome }), el("span", { text: p.cliente_cidade + ", " + p.cliente_uf }), el("span", { text: "Representante: " + ((p.representantes && p.representantes.nome) || "removido") }), el("span", { text: data(p.created_at, true) }))),
          el("div", { class: "pt-ponta" }, etiqueta("pedido", p.status), el("span", { class: "pt-num pt-peq", text: p.total_estimado === null || p.total_estimado === undefined ? "a cotar" : moeda(p.total_estimado) }))))))
          : vazio("Nenhum pedido aqui", status ? "Não há pedidos nesta situação." : "Os pedidos dos representantes aparecem aqui assim que forem enviados.")];
      function detalhe(p) {
        if (!p) return [lig("gestao-pedidos", [P.icone("voltar"), "Pedidos"], { class: "pt-voltar" }), el("h1", { text: "Pedido não encontrado" })];
        const erro = aviso("erro"), r = p.representantes || {};
        const st = campo({ id: "pt-gp-status", rotulo: "Situação", tipo: "select", semOpcional: true, opcoes: Object.keys(P.rotulos.pedido).map((k) => [k, P.rotulos.pedido[k][0]]), valor: p.status });
        const resp = campo({ id: "pt-gp-resp", rotulo: "Recado para o representante", tipo: "textarea", max: 2000, valor: p.resposta || "", dica: "Aparece para o representante dentro do pedido. Ex.: previsão de entrega ou item em falta." });
        const form = aoEnviar(el("form", { novalidate: true, class: "pt-bloco" }, el("h2", { text: "Atualizar o pedido" }), st.caixa, resp.caixa, erro, el("div", { class: "pt-acoes" }, btn("Salvar", { tipo: "submit" }))), async () => {
          await g().statusPedido(p.id, st.input.value, resp.input.value.trim());
          toast("Pedido atualizado."); P.desenhar();
        }, erro);
        return [lig("gestao-pedidos", [P.icone("voltar"), "Pedidos"], { class: "pt-voltar" }),
          cab("Pedido nº " + p.numero, "Enviado em " + data(p.created_at, true) + (p.tabelas_preco && p.tabelas_preco.titulo ? ". Tabela: " + p.tabelas_preco.titulo + "." : ".")),
          el("p", null, etiqueta("pedido", p.status)),
          el("div", { class: "pt-duas" },
            el("div", { class: "pt-coluna" }, el("section", { class: "pt-bloco" }, el("h2", { text: "Itens" }), tabelaItens(p.pedido_itens || [], true)), el("section", { class: "pt-bloco" }, el("h2", { text: "Cliente" }), dadosCliente(p))),
            el("div", { class: "pt-coluna" }, el("section", { class: "pt-bloco" }, el("h2", { text: "Representante" }), definicoes([["Nome", r.nome], ["Empresa", r.empresa], ["Telefone", r.telefone], ["E-mail", r.email]])), form))];
      }
    },
  };

  /* ---------- Representantes ---------- */
  const CONTA = { sem_convite: ["Sem convite", "alerta"], convidado: ["Convite enviado", ""], ativa: ["Conta ativa", "ok"] };
  P.telas["gestao-representantes"] = {
    titulo: "Representantes",
    async desenhar() {
      const [lista, regioes] = await Promise.all([g().representantes(), g().regioes()]);
      const nomeRegiao = (id) => { const r = regioes.find((x) => x.id === id); return r ? r.nome : ""; };
      const editar = (r) => formulario(r ? "Editar cadastro" : "Novo cadastro", [
        { nome: "nome", rotulo: "Nome completo", obrigatorio: true, max: 120 },
        { nome: "email", rotulo: "E-mail de acesso", tipo: "email", obrigatorio: true, max: 160, attrs: r && r.conta !== "sem_convite" ? { readonly: true } : { autocapitalize: "none", spellcheck: "false" }, dica: r && r.conta !== "sem_convite" ? "O e-mail não muda depois do convite." : "É para este e-mail que o convite vai." },
        { nome: "telefone", rotulo: "Telefone", tipo: "tel", max: 30 }, { nome: "empresa", rotulo: "Empresa", max: 160 }, { nome: "cnpj", rotulo: "CNPJ", max: 20 }, { nome: "cidade", rotulo: "Cidade", max: 120 },
        { nome: "uf", rotulo: "Estado", tipo: "select", opcoes: [["", "Escolha"]].concat(UFS.map((u) => [u, u])) },
        { nome: "papel", rotulo: "Perfil de acesso", tipo: "select", obrigatorio: true, padrao: "representante", opcoes: [["representante", "Representante"], ["admin", "Gestão da DULAR"]], dica: "Gestão vê e altera tudo, e precisa da verificação em duas etapas." },
        { nome: "regioes", rotulo: "Regiões atendidas", tipo: "multi", opcoes: regioes.filter((x) => x.ativa || (r && r.regioes.indexOf(x.id) >= 0)).map((x) => [x.id, x.nome]), dica: "Definem quais tabelas de preço a pessoa enxerga.", vazio: "Crie as regiões antes." },
        { nome: "ativo", rotulo: "Acesso liberado", tipo: "checkbox", padrao: true, dica: "Desmarque para suspender. As sessões abertas caem na hora." }],
      r, async (v) => {
        const id = await g().salvarRepresentante(Object.assign({ id: r ? r.id : null }, v));
        toast(r ? "Cadastro salvo." : "Cadastro criado. Agora envie o convite.");
        return id;
      }, { largo: true, extra: (fechar) => (r && !r.eu ? [
        r.conta !== "sem_convite" ? btn("Encerrar sessões", { cls: "texto", acao: () => { fechar(); agir(["Encerrar as sessões de " + r.nome + "?", "A pessoa vai precisar entrar de novo em todos os aparelhos.", "Encerrar sessões"], () => g().encerrarSessoes(r.id), "Sessões encerradas."); } }) : null,
        r.etapa ? btn("Redefinir verificação", { cls: "texto", acao: () => { fechar(); agir(["Redefinir a verificação em duas etapas de " + r.nome + "?", "Use quando a pessoa trocou ou perdeu o celular. Ela entra com a senha e configura de novo.", "Redefinir", true], () => g().redefinirEtapa(r.id), "Verificação redefinida."); } }) : null,
        btn("Remover", { cls: "texto", acao: () => { fechar(); agir(["Remover o cadastro de " + r.nome + "?", "A conta e o acesso são apagados. Quem já fez pedidos não pode ser removido: nesse caso, suspenda o acesso.", "Remover", true], () => g().removerRepresentante(r.id), "Cadastro removido."); } })] : null) });
      const convidar = (r, botao) => ocupado(botao, async () => { try { await g().convidar(r.id); toast("Convite enviado para " + r.email + "."); P.desenhar(); } catch (e) { toast(mensagem(e)); } });
      return [cab("Representantes", "Quem tem acesso ao portal. O acesso é individual e começa por um convite enviado ao e-mail da pessoa.", btn("Novo cadastro", { acao: () => editar(null) })),
        lista.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, lista.map((r) => {
          const b = r.ativo && r.conta !== "ativa" ? btn(r.conta === "convidado" ? "Reenviar convite" : "Enviar convite", { cls: "curto" }) : null;
          if (b) b.addEventListener("click", () => convidar(r, b));
          return el("li", null,
            el("div", null, el("span", { class: "pt-item-titulo", text: r.nome }), " ", r.papel === "admin" ? tag("Gestão") : null, " ", tag(CONTA[r.conta][0], CONTA[r.conta][1]), " ", r.etapa ? tag("Duas etapas", "ok") : null, " ", r.ativo ? null : tag("Suspenso", "erro"), r.eu ? [" ", tag("Você", "neutro")] : null,
              el("div", { class: "pt-item-meta" }, el("span", { text: r.email }), r.empresa ? el("span", { text: r.empresa }) : null, el("span", { text: r.regioes.map(nomeRegiao).filter(Boolean).join(", ") || "Sem região" }), el("span", { text: r.ultimo_acesso_em ? "Último acesso em " + data(r.ultimo_acesso_em, true) : "Ainda não entrou" }))),
            el("div", { class: "pt-acoes" }, b, btn("Editar", { cls: "linha curto", acao: () => editar(r) })));
        }))) : vazio("Nenhum cadastro ainda", "Cadastre a primeira pessoa e envie o convite.")];
    },
  };

  /* ---------- Regiões ---------- */
  P.telas["gestao-regioes"] = {
    titulo: "Regiões",
    async desenhar() {
      const regioes = await g().regioes();
      const editar = (r) => formulario(r ? "Editar região" : "Nova região", [
        { nome: "nome", rotulo: "Nome da região", obrigatorio: true, max: 80, exemplo: "Ex.: Grande BH", inteiro: true },
        { nome: "ufs", rotulo: "Estados da região", tipo: "multi", opcoes: UFS.map((u) => [u, u]), dica: "Só para referência. O que define o acesso é ligar a região ao representante e à tabela." },
        { nome: "ativa", rotulo: "Região ativa", tipo: "checkbox", padrao: true }], r, (v) => g().salvarRegiao(Object.assign({ id: r ? r.id : null }, v)),
      { extra: (fechar) => (r ? btn("Remover", { cls: "texto", acao: () => { fechar(); agir(["Remover a região " + r.nome + "?", "Os representantes e as tabelas ligados a ela perdem essa ligação.", "Remover", true], () => g().removerRegiao(r.id), "Região removida."); } }) : null) });
      return [cab("Regiões", "Cada representante atende uma ou mais regiões, e cada tabela de preços vale para as regiões que você marcar.", btn("Nova região", { acao: () => editar(null) })),
        regioes.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, regioes.map((r) => el("li", null,
          el("div", null, el("span", { class: "pt-item-titulo", text: r.nome }), " ", r.ativa ? null : tag("Inativa", "neutro"), el("div", { class: "pt-item-meta" }, el("span", { text: (r.ufs || []).join(", ") || "Sem estados marcados" }))),
          btn("Editar", { cls: "linha curto", acao: () => editar(r) })))))
          : vazio("Nenhuma região criada", "Comece pelas regiões: sem elas, as tabelas de preço não chegam a ninguém.")];
    },
  };

  /* ---------- Tabelas de preço ---------- */
  function lerPreco(t) {
    let s = String(t || "").replace(/[R$\s]/g, "");
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
    return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : NaN;
  }
  function lerItens(texto, catalogo) {
    const linhas = String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean), itens = [], erros = [];
    linhas.forEach((l, k) => {
      const c = (l.indexOf("\t") >= 0 ? l.split("\t") : l.split(";")).map((x) => x.trim().replace(/^"|"$/g, ""));
      if (k === 0 && /produto/i.test(c[0]) && isNaN(lerPreco(c[c.length - 1]))) return;
      const preco = lerPreco(c[4]), min = c[3] === "" || c[3] === undefined ? 1 : Number(c[3]);
      if (c.length < 5 || c[0].length < 2 || isNaN(preco) || !(Number.isInteger(min) && min >= 1)) { erros.push(k + 1); return; }
      const achado = catalogo.find((p) => normal(p.nome) === normal(c[0]));
      itens.push({ descricao: c[0].slice(0, 200), embalagem: (c[1] || "").slice(0, 40), unidade_venda: (c[2] || "unidade").slice(0, 60), qtd_minima: min, preco: preco, produto_slug: achado ? achado.slug : null });
    });
    return { itens: itens, erros: erros };
  }
  P.telas["gestao-tabelas"] = {
    titulo: "Tabelas de preço",
    async desenhar(param) {
      const [tabelas, regioes] = await Promise.all([g().tabelas(), g().regioes()]);
      if (param) return itensDa(tabelas.find((t) => t.id === param));
      const editar = (t) => formulario(t ? "Editar tabela" : "Nova tabela de preços", [
        { nome: "titulo", rotulo: "Título", obrigatorio: true, max: 160, exemplo: "Ex.: Tabela Grande BH, janeiro de 2027", inteiro: true },
        { nome: "descricao", rotulo: "Observações", tipo: "textarea", max: 1000, inteiro: true, dica: "Ex.: pedido mínimo, frete, prazo." },
        { nome: "vigencia_inicio", rotulo: "Vale a partir de", tipo: "date", obrigatorio: true, padrao: P.hoje() }, { nome: "vigencia_fim", rotulo: "Vale até", tipo: "date", dica: "Deixe em branco se não tem data para acabar." },
        { nome: "todas_regioes", rotulo: "Vale para todas as regiões", tipo: "checkbox" },
        { nome: "regioes", rotulo: "Regiões em que a tabela vale", tipo: "multi", opcoes: regioes.filter((r) => r.ativa).map((r) => [r.id, r.nome]), vazio: "Crie as regiões antes." },
        { nome: "arquivo", rotulo: t && t.arquivo_nome ? "Trocar o arquivo (atual: " + t.arquivo_nome + ")" : "Arquivo da tabela", tipo: "file", inteiro: true, attrs: { accept: EXT_TABELA.map((e) => "." + e).join(",") }, dica: "PDF, Excel ou CSV, até 50 MB. Opcional se os itens forem cadastrados aqui." },
        { nome: "publicada", rotulo: "Publicar para os representantes", tipo: "checkbox", dica: "Só aparece para quem atende as regiões marcadas, dentro da vigência." }],
      t ? Object.assign({}, t, { regioes: (t.tabela_preco_regioes || []).map((r) => r.regiao_id) }) : null, async (v) => {
        if (v.vigencia_fim && v.vigencia_fim < v.vigencia_inicio) throw new Falha("A data final vem antes da inicial.");
        if (v.publicada && !v.todas_regioes && !v.regioes.length) throw new Falha("Marque pelo menos uma região, ou \"todas as regiões\", para publicar.");
        await g().salvarTabela(Object.assign({ id: t ? t.id : null, arquivo_path: t ? t.arquivo_path : null }, v), v.todas_regioes ? [] : v.regioes, v.arquivo);
        toast("Tabela salva.");
      }, { largo: true, extra: (fechar) => (t ? btn("Remover", { cls: "texto", acao: () => { fechar(); agir(["Remover a tabela " + t.titulo + "?", "Os pedidos já feitos com ela continuam guardados, com os preços da época.", "Remover", true], () => g().removerTabela(t), "Tabela removida."); } }) : null) });
      return [cab("Tabelas de preço", "Cada tabela vale para as regiões marcadas e dentro da vigência. Os itens podem ter faixas de preço por volume.", btn("Nova tabela", { acao: () => editar(null) })),
        tabelas.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, tabelas.map((t) => {
          const n = (t.tabela_preco_itens && t.tabela_preco_itens[0] && t.tabela_preco_itens[0].count) || 0;
          const fora = t.vigencia_fim && t.vigencia_fim < P.hoje();
          return el("li", null,
            el("div", null, el("span", { class: "pt-item-titulo", text: t.titulo }), " ", t.publicada ? (fora ? tag("Fora de vigência", "erro") : tag("Publicada", "ok")) : tag("Rascunho", "neutro"),
              el("div", { class: "pt-item-meta" }, el("span", { text: vigencia(t) }), el("span", { text: t.todas_regioes ? "Todas as regiões" : ((t.tabela_preco_regioes || []).map((r) => r.regioes && r.regioes.nome).filter(Boolean).join(", ") || "Sem região") }),
                el("span", { text: n === 1 ? "1 linha de preço" : n + " linhas de preço" }), t.arquivo_nome ? el("span", { text: "Arquivo: " + t.arquivo_nome }) : null)),
            el("div", { class: "pt-acoes" }, btn("Itens e preços", { cls: "linha curto", acao: () => P.ir("gestao-tabelas/" + t.id) }), btn("Editar", { cls: "linha curto", acao: () => editar(t) })));
        }))) : vazio("Nenhuma tabela ainda", "Crie a tabela, marque as regiões e publique. Os representantes só veem as tabelas da própria região.")];
      async function itensDa(t) {
        if (!t) return [lig("gestao-tabelas", [P.icone("voltar"), "Tabelas de preço"], { class: "pt-voltar" }), el("h1", { text: "Tabela não encontrada" })];
        const [itens, catalogo] = await Promise.all([g().itens(t.id), g().catalogo()]);
        const erro = aviso("erro"), previa = aviso("");
        const texto = campo({ id: "pt-gt-itens", rotulo: "Itens da tabela", tipo: "textarea", semOpcional: true, inteiro: true, attrs: { rows: "12", spellcheck: "false" },
          valor: itens.map((i) => [i.descricao, i.embalagem || "", i.unidade_venda, i.qtd_minima, String(Number(i.preco).toFixed(2)).replace(".", ",")].join(";")).join("\n"),
          dica: "Uma linha por preço, com ponto e vírgula: Produto; Embalagem; Vendido por; Quantidade mínima; Preço. Para preço por volume, repita o produto com outra quantidade mínima. Pode colar direto do Excel." });
        const conferir = () => { const r = lerItens(texto.input.value, catalogo); P.dizer(previa, r.itens.length + (r.itens.length === 1 ? " linha pronta" : " linhas prontas") + (r.erros.length ? ". Linhas com problema: " + r.erros.slice(0, 12).join(", ") + (r.erros.length > 12 ? "…" : "") + "." : ". Nenhum problema encontrado.")); return r; };
        const form = aoEnviar(el("form", { novalidate: true, class: "pt-bloco" }, texto.caixa,
          el("p", { class: "pt-dica", text: "Exemplo: Água Sanitária; 1 L; caixa com 12; 1; 28,90  e na linha de baixo  Água Sanitária; 1 L; caixa com 12; 50; 26,50" }), previa, erro,
          el("div", { class: "pt-acoes" }, btn("Conferir", { cls: "linha", acao: conferir }), btn("Salvar itens", { tipo: "submit" }))), async () => {
          const r = conferir();
          if (r.erros.length) throw new Falha("Corrija as linhas com problema antes de salvar.");
          if (!(await confirmar("Substituir os itens desta tabela?", "Os " + itens.length + " itens atuais saem e entram os " + r.itens.length + " que estão na caixa de texto.", "Substituir"))) throw SILENCIO;
          const n = await g().substituirItens(t.id, r.itens);
          toast(n + " itens salvos."); P.desenhar();
        }, erro);
        return [lig("gestao-tabelas", [P.icone("voltar"), "Tabelas de preço"], { class: "pt-voltar" }), cab("Itens de " + t.titulo, vigencia(t) + "."), form];
      }
    },
  };

  /* ---------- Materiais e documentos ---------- */
  const CATEGORIAS = { vendas: ["Catálogo", "Apresentação", "Fotos de produto", "Campanha", "Tabela comparativa", "Vídeo"], licitacao: ["Empresa", "Certidões", "Registros Anvisa", "Fichas e laudos", "Declarações", "Atestados"] };
  P.telas["gestao-materiais"] = {
    titulo: "Materiais e documentos",
    async desenhar() {
      const [materiais, catalogo] = await Promise.all([g().materiais(), g().catalogo()]);
      const editar = (m, secao) => formulario(m ? "Editar" : (secao === "licitacao" ? "Novo documento de licitação" : "Novo material de venda"), [
        { nome: "titulo", rotulo: "Título", obrigatorio: true, max: 160, inteiro: true },
        { nome: "categoria", rotulo: "Tipo", obrigatorio: true, max: 60, padrao: CATEGORIAS[secao][0], attrs: { list: "pt-categorias-" + secao }, dica: "Sugestões: " + CATEGORIAS[secao].join(", ") + "." },
        { nome: "validade", rotulo: "Validade", tipo: "date", dica: "Para certidões e registros com data de vencimento." },
        { nome: "descricao", rotulo: "Descrição", tipo: "textarea", max: 1000, inteiro: true },
        { nome: "produto_slug", rotulo: "Produto relacionado", tipo: "select", opcoes: [["", "Nenhum"]].concat(catalogo.map((p) => [p.slug, p.nome])) },
        { nome: "link", rotulo: "Link externo", tipo: "url", max: 500, exemplo: "https://", dica: "Para vídeos e pastas grandes. Use quando não houver arquivo." },
        { nome: "arquivo", rotulo: m && m.arquivo_nome ? "Trocar o arquivo (atual: " + m.arquivo_nome + ")" : "Arquivo", tipo: "file", inteiro: true, attrs: { accept: EXT_MATERIAL.map((e) => "." + e).join(",") }, dica: "PDF, Office, imagem ou ZIP, até 50 MB." },
        { nome: "publicado", rotulo: "Publicar para os representantes", tipo: "checkbox" }], m, async (v) => {
        if (v.link && !P.linkSeguro(v.link)) throw new Falha("O link precisa começar com https://");
        if (!v.arquivo && !v.link && !(m && m.arquivo_path)) throw new Falha("Envie um arquivo ou informe um link.");
        await g().salvarMaterial(Object.assign({ id: m ? m.id : null, secao: secao, arquivo_path: m ? m.arquivo_path : null }, v), v.arquivo);
        toast("Salvo.");
      }, { largo: true, extra: (fechar) => (m ? btn("Remover", { cls: "texto", acao: () => { fechar(); agir(["Remover " + m.titulo + "?", "O arquivo é apagado do portal.", "Remover", true], () => g().removerMaterial(m), "Removido."); } }) : null) });
      const bloco = (secao, titulo) => {
        const lista = materiais.filter((m) => m.secao === secao);
        return el("section", { class: "pt-bloco", "aria-labelledby": "pt-gm-" + secao },
          el("div", { class: "pt-cab" }, el("h2", { id: "pt-gm-" + secao, text: titulo }), btn(secao === "licitacao" ? "Novo documento" : "Novo material", { cls: "curto", acao: () => editar(null, secao) })),
          el("datalist", { id: "pt-categorias-" + secao }, CATEGORIAS[secao].map((c) => el("option", { value: c }))),
          lista.length ? el("ul", { class: "pt-lista" }, lista.map((m) => {
            const dias = m.validade ? Math.round((new Date(m.validade + "T12:00:00") - new Date(P.hoje() + "T12:00:00")) / 86400000) : null;
            const b = m.arquivo_path ? btn("Baixar", { cls: "texto curto" }) : null;
            if (b) b.addEventListener("click", () => baixar(b, "portal", m.arquivo_path, m.arquivo_nome || m.titulo, null));
            return el("li", null,
              el("div", null, el("span", { class: "pt-item-titulo", text: m.titulo }), " ", m.publicado ? tag("Publicado", "ok") : tag("Rascunho", "neutro"), " ", dias === null ? null : (dias < 0 ? tag("Vencido", "erro") : dias <= 30 ? tag("Vence em " + dias + " dias", "alerta") : null),
                el("div", { class: "pt-item-meta" }, el("span", { text: m.categoria }), m.validade ? el("span", { text: "Validade: " + data(m.validade) }) : null, m.arquivo_nome ? el("span", { text: m.arquivo_nome + (m.arquivo_tamanho ? " (" + tamanho(m.arquivo_tamanho) + ")" : "") }) : el("span", { text: "Link externo" }))),
              el("div", { class: "pt-acoes" }, b, btn("Editar", { cls: "linha curto", acao: () => editar(m, secao) })));
          })) : el("p", { class: "pt-mudo", text: "Nada publicado nesta parte ainda." }));
      };
      return [cab("Materiais e documentos", "O que os representantes baixam: materiais de venda e documentos para licitação."), bloco("vendas", "Materiais de venda"), bloco("licitacao", "Documentos de licitação")];
    },
  };

  /* ---------- Comunicados ---------- */
  P.telas["gestao-comunicados"] = {
    titulo: "Comunicados",
    async desenhar() {
      const lista = await g().comunicados();
      const editar = (c) => formulario(c ? "Editar comunicado" : "Novo comunicado", [
        { nome: "titulo", rotulo: "Título", obrigatorio: true, max: 160, inteiro: true }, { nome: "corpo", rotulo: "Texto", tipo: "textarea", obrigatorio: true, max: 4000, inteiro: true },
        { nome: "fixado", rotulo: "Fixar no topo", tipo: "checkbox" }, { nome: "publicado", rotulo: "Publicar para os representantes", tipo: "checkbox", padrao: true }], c,
      (v) => g().salvarComunicado(Object.assign({ id: c ? c.id : null }, v)),
      { extra: (fechar) => (c ? btn("Remover", { cls: "texto", acao: () => { fechar(); agir(["Remover este comunicado?", "Ele some da tela inicial dos representantes.", "Remover", true], () => g().removerComunicado(c.id), "Comunicado removido."); } }) : null) });
      return [cab("Comunicados", "Recados que aparecem na tela inicial de todos os representantes.", btn("Novo comunicado", { acao: () => editar(null) })),
        lista.length ? lista.map((c) => el("article", { class: "pt-bloco" + (c.fixado ? " fixado" : "") },
          el("div", { class: "pt-cab" }, el("h2", null, c.titulo, " ", c.publicado ? tag("Publicado", "ok") : tag("Rascunho", "neutro"), c.fixado ? [" ", tag("Fixado")] : null), btn("Editar", { cls: "linha curto", acao: () => editar(c) })),
          el("p", { class: "pt-mudo pt-peq", text: c.publicado_em ? "Publicado em " + data(c.publicado_em, true) : "Criado em " + data(c.created_at, true) }), paragrafos(c.corpo)))
          : vazio("Nenhum comunicado", "Use os comunicados para avisar sobre campanha, reajuste ou produto novo.")];
    },
  };

  /* ---------- Atendimento do site ---------- */
  P.telas["gestao-atendimento"] = {
    titulo: "Atendimento do site",
    async desenhar(param) {
      const tipo = ATENDIMENTO[param] ? param : "contatos", cfgTipo = ATENDIMENTO[tipo];
      const [linhas, reps] = await Promise.all([g().atendimento(tipo), tipo === "parceiros_leads" ? g().representantes() : Promise.resolve([])]);
      const abrir = (l) => {
        const campos = { contatos: [["Motivo", l.motivo], ["Empresa", l.empresa], ["Produto", l.produto], ["Lote", l.lote], ["Validade", l.validade]], parceiros_leads: [["Empresa", l.empresa], ["CNPJ", l.cnpj], ["Perfil", l.perfil], ["Origem", l.origem]], candidaturas: [["Área de interesse", l.area]] }[tipo];
        const curriculo = tipo === "candidaturas" ? (l.curriculo_arquivo ? btn("Abrir currículo", { cls: "linha", icone: "baixar" }) : (P.linkSeguro(l.curriculo_link) ? btn("Abrir currículo (link)", { cls: "linha", href: l.curriculo_link, fora: true }) : null)) : null;
        if (curriculo && l.curriculo_arquivo) curriculo.addEventListener("click", () => ocupado(curriculo, async () => { try { await g().abrirCurriculo(l); } catch (e) { toast(mensagem(e)); } }));
        formulario(l.nome, [
          { nome: "status", rotulo: "Situação", tipo: "select", obrigatorio: true, opcoes: Object.keys(cfgTipo.status).map((k) => [k, cfgTipo.status[k][0]]) },
          tipo === "parceiros_leads" ? { nome: "representante_id", rotulo: "Encaminhar para o representante", tipo: "select", opcoes: [["", "Ninguém"]].concat(reps.filter((r) => r.ativo).map((r) => [r.id, r.nome])), dica: "O contato aparece no portal desse representante." } : null,
          { nome: "anotacao", rotulo: "Anotação", tipo: "textarea", max: 2000, inteiro: true, dica: tipo === "parceiros_leads" ? "O representante responsável também vê esta anotação." : "Só a gestão vê." }].filter(Boolean),
        l, async (v) => { await g().atender(tipo, l.id, tipo === "parceiros_leads" ? { status: v.status, anotacao: v.anotacao || null, representante_id: v.representante_id || null } : { status: v.status, anotacao: v.anotacao || null }); toast("Atendimento salvo."); },
        { largo: true, intro: "Recebido em " + data(l.created_at, true) + ".",
          extra: (fechar) => btn("Apagar", { cls: "texto", acao: () => { fechar(); agir(["Apagar os dados de " + l.nome + "?", "Os dados pessoais deste cadastro são apagados de vez" + (tipo === "candidaturas" ? ", junto com o currículo." : "."), "Apagar", true], () => g().apagarAtendimento(tipo, l), "Dados apagados."); } }) });
        const d = document.querySelector("dialog.pt-dialogo[open] form");
        if (d) d.insertBefore(el("div", { class: "pt-coluna" }, definicoes([["Nome", l.nome], ["Telefone", l.telefone], ["E-mail", l.email], ["Cidade", [l.cidade, l.uf].filter(Boolean).join(", ")]].concat(campos)),
          l.mensagem ? el("p", null, el("b", { text: "Mensagem: " }), l.mensagem) : null, curriculo ? el("div", { class: "pt-acoes" }, curriculo) : null), d.querySelector(".pt-grade"));
      };
      return [cab("Atendimento do site", "O que chega pelos formulários do site. Os dados pessoais ficam só aqui, com acesso restrito à gestão."),
        filtros(Object.keys(ATENDIMENTO).map((k) => [k, ATENDIMENTO[k].titulo]), tipo, (t) => P.ir("gestao-atendimento/" + t)),
        linhas.length ? el("div", { class: "pt-bloco" }, el("ul", { class: "pt-lista" }, linhas.map((l) => {
          const st = cfgTipo.status[l.status] || [l.status, "neutro"];
          return el("li", null,
            el("div", null, el("span", { class: "pt-item-titulo", text: l.nome + (l.empresa ? ", " + l.empresa : "") }), " ", tag(st[0], st[1]),
              el("div", { class: "pt-item-meta" }, el("span", { text: [l.cidade, l.uf].filter(Boolean).join(", ") }), el("span", { text: l.motivo || l.perfil || l.area || "" }), el("span", { text: data(l.created_at, true) }),
                tipo === "parceiros_leads" && l.representantes ? el("span", { text: "Com " + l.representantes.nome }) : null)),
            btn("Abrir", { cls: "linha curto", acao: () => abrir(l) }));
        }))) : vazio("Nada por aqui", "Quando alguém enviar este formulário pelo site, aparece nesta lista.")];
    },
  };

  /* ---------- Registros de acesso ---------- */
  P.telas["gestao-registros"] = {
    titulo: "Registros de acesso",
    async desenhar() {
      const linhas = await g().registros();
      return [cab("Registros de acesso", "Os 200 registros mais recentes: quem entrou, o que baixou e o que a gestão alterou. Guardados por 24 meses."),
        linhas.length ? el("div", { class: "pt-rolagem" }, el("table", { class: "pt-tabela empilha" }, el("caption", { class: "pt-so-leitor", text: "Registros de acesso" }),
          el("thead", null, el("tr", null, el("th", { scope: "col", text: "Quando" }), el("th", { scope: "col", text: "Quem" }), el("th", { scope: "col", text: "O quê" }), el("th", { scope: "col", text: "Detalhe" }))),
          el("tbody", null, linhas.map((l) => el("tr", null, el("td", { "data-rotulo": "Quando", class: "pt-num", text: data(l.created_at, true) }), el("td", { "data-rotulo": "Quem", text: (l.representantes && l.representantes.nome) || "Sistema" }),
            el("td", { "data-rotulo": "O quê", text: ACOES[l.acao] || l.acao }), el("td", { "data-rotulo": "Detalhe", text: l.alvo || "" }))))))
          : vazio("Nenhum registro ainda", "Os acessos e downloads aparecem aqui.")];
    },
  };
})();
