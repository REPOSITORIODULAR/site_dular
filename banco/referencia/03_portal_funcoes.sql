-- =====================================================================
-- Portal do representante: funções do portal, da gestão e cadastro só por convite
-- As funções com poder ampliado ficam no esquema "privado" (fora da API) e
-- conferem a sessão antes de qualquer coisa. O que a API enxerga são atalhos
-- em "public", sem poder próprio, liberados só para quem está logado.
-- =====================================================================

create index if not exists tabela_preco_itens_produto_idx on public.tabela_preco_itens (produto_slug);
create index if not exists materiais_produto_idx on public.materiais (produto_slug);
create index if not exists pedidos_tabela_idx on public.pedidos (tabela_id);
create index if not exists pedido_itens_item_idx on public.pedido_itens (item_tabela_id);
create index if not exists pedido_itens_produto_idx on public.pedido_itens (produto_slug);
create index if not exists portal_registros_representante_idx on public.portal_registros (representante_id);

-- O portal nunca fica sem gestor.
create or replace function privado.representante_antes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_perde boolean := false;
begin
  if tg_op = 'DELETE' then
    v_perde := old.papel = 'admin' and old.ativo and old.user_id is not null;
  elsif tg_op = 'UPDATE' then
    v_perde := old.papel = 'admin' and old.ativo and old.user_id is not null
               and (new.papel <> 'admin' or not new.ativo or new.user_id is null);
  end if;
  if v_perde and not exists (select 1 from public.representantes r
       where r.id <> old.id and r.papel = 'admin' and r.ativo and r.user_id is not null) then
    raise exception 'O portal precisa de pelo menos um gestor ativo.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.email := lower(btrim(new.email));
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Cadastro só por convite: ninguém cria conta sozinho, mesmo que o cadastro
-- público fique ligado no painel por engano. A conta nasce sem senha: quem
-- define a senha é a própria pessoa, pelo link do convite.
-- ---------------------------------------------------------------------
create or replace function privado.autorizar_cadastro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or not exists (
       select 1 from public.representantes r
       where r.email = lower(btrim(new.email)) and r.ativo and r.user_id is null
         and r.convite_liberado_ate is not null and r.convite_liberado_ate > now()) then
    raise exception 'Cadastro permitido somente por convite da DULAR.' using errcode = '42501';
  end if;
  if coalesce(new.encrypted_password, '') <> '' then
    raise exception 'A senha é definida pela própria pessoa, pelo link do convite.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger portal_autorizar_cadastro before insert on auth.users
  for each row execute function privado.autorizar_cadastro();

create or replace function privado.vincular_cadastro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.representantes r set user_id = new.id, convite_liberado_ate = null
   where r.email = lower(btrim(new.email)) and r.user_id is null;
  return null;
end $$;
create trigger portal_vincular_cadastro after insert on auth.users
  for each row execute function privado.vincular_cadastro();

create or replace function privado.sincronizar_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.email is distinct from old.email then
    update public.representantes r set email = lower(btrim(new.email)) where r.user_id = new.id;
  end if;
  return null;
end $$;
create trigger portal_sincronizar_email after update of email on auth.users
  for each row execute function privado.sincronizar_email();

-- ---------------------------------------------------------------------
-- Portal
-- ---------------------------------------------------------------------
create or replace function privado.portal_inicio() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_aal text := coalesce((select auth.jwt()) ->> 'aal', 'aal1');
  v_r public.representantes;
  v_mfa boolean;
  v_sit text;
begin
  if v_uid is null then raise exception 'Sessão não encontrada.' using errcode = '42501'; end if;
  select * into v_r from public.representantes r where r.user_id = v_uid;
  if not found then return jsonb_build_object('situacao', 'sem_cadastro'); end if;
  if not v_r.ativo then return jsonb_build_object('situacao', 'suspenso'); end if;
  v_mfa := exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified');
  v_sit := case when v_mfa and v_aal <> 'aal2' then 'falta_etapa'
                when v_r.papel = 'admin' and not v_mfa then 'gestor_sem_etapa'
                else 'ok' end;
  if v_sit = 'ok' then
    update public.representantes set primeiro_acesso_em = coalesce(primeiro_acesso_em, now()), ultimo_acesso_em = now() where id = v_r.id;
    if not exists (select 1 from public.portal_registros g where g.user_id = v_uid and g.acao = 'acesso' and g.created_at > now() - interval '30 minutes') then
      insert into public.portal_registros (user_id, representante_id, acao) values (v_uid, v_r.id, 'acesso');
    end if;
  end if;
  return jsonb_build_object(
    'situacao', v_sit, 'papel', v_r.papel, 'etapa', v_mfa, 'aal', v_aal,
    'eu', jsonb_build_object('id', v_r.id, 'nome', v_r.nome, 'email', v_r.email, 'telefone', v_r.telefone,
                             'empresa', v_r.empresa, 'cnpj', v_r.cnpj, 'cidade', v_r.cidade, 'uf', v_r.uf),
    'regioes', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome) order by g.nome)
                           from public.representante_regioes rr join public.regioes g on g.id = rr.regiao_id
                          where rr.representante_id = v_r.id and g.ativa), '[]'::jsonb));
end $$;

create or replace function privado.portal_registrar(p_acao text, p_alvo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Sessão não encontrada.' using errcode = '42501'; end if;
  if p_acao is null or p_acao not in ('baixou_tabela', 'baixou_material', 'baixou_documento', 'abriu_link', 'senha_alterada', 'etapa_ativada', 'etapa_removida', 'saiu') then
    raise exception 'Ação desconhecida.';
  end if;
  if (select count(*) from public.portal_registros g where g.user_id = v_uid and g.created_at > now() - interval '1 hour') >= 300 then return; end if;
  insert into public.portal_registros (user_id, representante_id, acao, alvo)
  values (v_uid, (select r.id from public.representantes r where r.user_id = v_uid), p_acao, left(nullif(btrim(coalesce(p_alvo, '')), ''), 200));
end $$;

-- Pedido: o preço nunca vem do navegador. O servidor escolhe a faixa de volume da tabela da região.
create or replace function privado.portal_enviar_pedido(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_rep uuid := (select privado.meu_id());
  v_tabela uuid := nullif(p ->> 'tabela_id', '')::uuid;
  v_itens jsonb := coalesce(p -> 'itens', '[]'::jsonb);
  v_pedido public.pedidos;
  v_total numeric(14,2) := 0;
  v_com_preco integer := 0;
  v_item public.tabela_preco_itens;
  v_faixa public.tabela_preco_itens;
  v_min integer;
  v_qtd integer;
  v_slug text;
  v_desc text;
  i jsonb;
begin
  if v_rep is null then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  if jsonb_typeof(v_itens) <> 'array' or jsonb_array_length(v_itens) = 0 then raise exception 'Inclua pelo menos um item no pedido.'; end if;
  if jsonb_array_length(v_itens) > 200 then raise exception 'Cada pedido aceita até 200 itens. Divida em mais de um pedido.'; end if;
  if (select count(*) from public.pedidos d where d.representante_id = v_rep and d.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Muitos pedidos em pouco tempo. Tente de novo em alguns minutos.';
  end if;
  if v_tabela is not null and not privado.ve_tabela(v_tabela) then
    raise exception 'Esta tabela de preços não está disponível para a sua região ou saiu de vigência. Atualize a página.';
  end if;
  if char_length(btrim(coalesce(p ->> 'cliente_nome', ''))) < 2 then raise exception 'Informe o nome ou a razão social do cliente.'; end if;
  if char_length(btrim(coalesce(p ->> 'cliente_cidade', ''))) < 2 then raise exception 'Informe a cidade do cliente.'; end if;
  if upper(btrim(coalesce(p ->> 'cliente_uf', ''))) !~ '^[A-Z]{2}$' then raise exception 'Informe o estado do cliente.'; end if;

  insert into public.pedidos (representante_id, tabela_id, cliente_nome, cliente_cnpj, cliente_cidade, cliente_uf, cliente_contato, condicao_pagamento, observacoes)
  values (v_rep, v_tabela, btrim(p ->> 'cliente_nome'), nullif(btrim(coalesce(p ->> 'cliente_cnpj', '')), ''),
          btrim(p ->> 'cliente_cidade'), upper(btrim(p ->> 'cliente_uf')), nullif(btrim(coalesce(p ->> 'cliente_contato', '')), ''),
          nullif(btrim(coalesce(p ->> 'condicao_pagamento', '')), ''), nullif(btrim(coalesce(p ->> 'observacoes', '')), ''))
  returning * into v_pedido;

  for i in select * from jsonb_array_elements(v_itens) loop
    if coalesce(i ->> 'quantidade', '') !~ '^[0-9]{1,6}$' or (i ->> 'quantidade')::integer < 1 then
      raise exception 'Confira as quantidades: use números inteiros a partir de 1.';
    end if;
    v_qtd := (i ->> 'quantidade')::integer;
    if nullif(i ->> 'item_id', '') is not null then
      if v_tabela is null then raise exception 'Escolha a tabela de preços do pedido.'; end if;
      select * into v_item from public.tabela_preco_itens t where t.id = (i ->> 'item_id')::uuid and t.tabela_id = v_tabela;
      if not found then raise exception 'Um dos itens não faz parte desta tabela de preços. Atualize a página.'; end if;
      select * into v_faixa from public.tabela_preco_itens t
       where t.tabela_id = v_tabela and t.descricao = v_item.descricao and t.embalagem = v_item.embalagem and t.qtd_minima <= v_qtd
       order by t.qtd_minima desc limit 1;
      if not found then
        select min(t.qtd_minima) into v_min from public.tabela_preco_itens t
         where t.tabela_id = v_tabela and t.descricao = v_item.descricao and t.embalagem = v_item.embalagem;
        raise exception 'A quantidade mínima de % é %.', v_item.descricao, v_min;
      end if;
      insert into public.pedido_itens (pedido_id, item_tabela_id, produto_slug, descricao, embalagem, unidade, quantidade, preco_unitario)
      values (v_pedido.id, v_faixa.id, v_faixa.produto_slug, v_faixa.descricao, nullif(v_faixa.embalagem, ''), v_faixa.unidade_venda, v_qtd, v_faixa.preco);
      v_total := v_total + v_faixa.preco * v_qtd;
      v_com_preco := v_com_preco + 1;
    else
      v_desc := btrim(coalesce(i ->> 'descricao', ''));
      v_slug := nullif(i ->> 'produto_slug', '');
      if v_slug is not null and not exists (select 1 from public.produtos pr where pr.slug = v_slug and pr.publicado) then
        raise exception 'Um dos produtos não está mais no catálogo. Atualize a página.';
      end if;
      if char_length(v_desc) < 2 then raise exception 'Descreva cada item do pedido.'; end if;
      insert into public.pedido_itens (pedido_id, produto_slug, descricao, embalagem, unidade, quantidade)
      values (v_pedido.id, v_slug, left(v_desc, 200), nullif(left(btrim(coalesce(i ->> 'embalagem', '')), 40), ''),
              coalesce(nullif(left(btrim(coalesce(i ->> 'unidade', '')), 60), ''), 'unidade'), v_qtd);
    end if;
  end loop;

  update public.pedidos set total_estimado = case when v_com_preco > 0 then v_total end where id = v_pedido.id;
  return jsonb_build_object('id', v_pedido.id, 'numero', v_pedido.numero,
                            'total_estimado', case when v_com_preco > 0 then v_total end,
                            'itens_sem_preco', jsonb_array_length(v_itens) - v_com_preco);
end $$;

create or replace function privado.portal_cancelar_pedido(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rep uuid := (select privado.meu_id());
begin
  if v_rep is null then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  update public.pedidos set status = 'cancelado' where id = p_id and representante_id = v_rep and status = 'enviado';
  if not found then raise exception 'Este pedido já foi recebido pela DULAR. Para cancelar, fale com o comercial.'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Gestão (sempre com verificação em duas etapas cumprida)
-- ---------------------------------------------------------------------
create or replace function privado.exigir_gestao() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select privado.e_admin()) then raise exception 'Acesso restrito à gestão da DULAR.' using errcode = '42501'; end if;
end $$;

create or replace function privado.gestao_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_gestao();
  return jsonb_build_object(
    'pedidos', (select count(*) from public.pedidos where status = 'enviado'),
    'contatos', (select count(*) from public.contatos where status = 'novo'),
    'leads', (select count(*) from public.parceiros_leads where status = 'novo'),
    'candidaturas', (select count(*) from public.candidaturas where status = 'novo'),
    'representantes', (select count(*) from public.representantes where ativo and papel = 'representante'),
    'documentos_vencendo', (select count(*) from public.materiais where publicado and validade is not null and validade <= privado.hoje() + 30));
end $$;

create or replace function privado.gestao_representantes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_gestao();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'email', r.email, 'nome', r.nome, 'telefone', r.telefone, 'empresa', r.empresa, 'cnpj', r.cnpj,
      'cidade', r.cidade, 'uf', r.uf, 'papel', r.papel, 'ativo', r.ativo,
      'conta', case when r.user_id is null then 'sem_convite' when u.email_confirmed_at is null then 'convidado' else 'ativa' end,
      'etapa', exists (select 1 from auth.mfa_factors f where f.user_id = r.user_id and f.status = 'verified'),
      'eu', r.user_id is not null and r.user_id = (select auth.uid()),
      'convidado_em', r.convidado_em, 'ultimo_acesso_em', r.ultimo_acesso_em,
      'regioes', coalesce((select jsonb_agg(rr.regiao_id) from public.representante_regioes rr where rr.representante_id = r.id), '[]'::jsonb))
      order by r.nome)
    from public.representantes r left join auth.users u on u.id = r.user_id), '[]'::jsonb);
end $$;

create or replace function privado.gestao_salvar_representante(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := (select auth.uid());
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_atual public.representantes;
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_nome text := btrim(coalesce(p ->> 'nome', ''));
  v_papel text := coalesce(nullif(p ->> 'papel', ''), 'representante');
  v_ativo boolean := coalesce((p ->> 'ativo')::boolean, true);
  v_uf text := nullif(upper(btrim(coalesce(p ->> 'uf', ''))), '');
  v_regioes uuid[];
begin
  perform privado.exigir_gestao();
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 160 then raise exception 'Informe um e-mail válido.'; end if;
  if char_length(v_nome) < 2 then raise exception 'Informe o nome completo.'; end if;
  if v_papel not in ('representante', 'admin') then raise exception 'Perfil de acesso inválido.'; end if;
  if v_uf is not null and v_uf !~ '^[A-Z]{2}$' then raise exception 'Informe o estado com duas letras.'; end if;
  if exists (select 1 from public.representantes r where r.email = v_email and r.id is distinct from v_id) then
    raise exception 'Já existe um cadastro com este e-mail.';
  end if;
  if jsonb_typeof(p -> 'regioes') = 'array' then
    select coalesce(array_agg(x::uuid), '{}'::uuid[]) into v_regioes from jsonb_array_elements_text(p -> 'regioes') x;
  end if;

  if v_id is null then
    insert into public.representantes (email, nome, telefone, empresa, cnpj, cidade, uf, papel, ativo, criado_por)
    values (v_email, v_nome, nullif(btrim(coalesce(p ->> 'telefone', '')), ''), nullif(btrim(coalesce(p ->> 'empresa', '')), ''),
            nullif(btrim(coalesce(p ->> 'cnpj', '')), ''), nullif(btrim(coalesce(p ->> 'cidade', '')), ''), v_uf, v_papel, v_ativo, v_eu)
    returning id into v_id;
  else
    select * into v_atual from public.representantes r where r.id = v_id for update;
    if not found then raise exception 'Cadastro não encontrado.'; end if;
    if v_atual.user_id is not null and v_atual.user_id = v_eu and (v_papel <> v_atual.papel or v_ativo <> v_atual.ativo) then
      raise exception 'Peça a outro gestor para mudar o seu próprio acesso.';
    end if;
    if v_atual.user_id is not null and v_email <> v_atual.email then
      raise exception 'O e-mail de quem já tem conta não pode ser trocado por aqui.';
    end if;
    update public.representantes
       set email = v_email, nome = v_nome, telefone = nullif(btrim(coalesce(p ->> 'telefone', '')), ''),
           empresa = nullif(btrim(coalesce(p ->> 'empresa', '')), ''), cnpj = nullif(btrim(coalesce(p ->> 'cnpj', '')), ''),
           cidade = nullif(btrim(coalesce(p ->> 'cidade', '')), ''), uf = v_uf, papel = v_papel, ativo = v_ativo
     where id = v_id;
    if v_atual.ativo and not v_ativo and v_atual.user_id is not null then
      delete from auth.sessions s where s.user_id = v_atual.user_id;
    end if;
  end if;

  if v_regioes is not null then
    delete from public.representante_regioes rr where rr.representante_id = v_id and rr.regiao_id <> all (v_regioes);
    insert into public.representante_regioes (representante_id, regiao_id)
    select v_id, g.id from public.regioes g where g.id = any (v_regioes)
    on conflict do nothing;
  end if;
  insert into public.portal_registros (user_id, representante_id, acao, alvo) values (v_eu, v_id, 'gestao_cadastro', v_email);
  return v_id;
end $$;

-- Abre por 10 minutos a criação da conta de um e-mail já cadastrado. Quem cria a conta e envia o e-mail é a função "portal-convite".
create or replace function privado.gestao_liberar_convite(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.representantes;
  v_confirmado boolean;
begin
  perform privado.exigir_gestao();
  select * into v_r from public.representantes r where r.id = p_id for update;
  if not found then raise exception 'Cadastro não encontrado.'; end if;
  if not v_r.ativo then raise exception 'Reative o cadastro antes de convidar.'; end if;
  if v_r.user_id is not null then
    select u.email_confirmed_at is not null into v_confirmado from auth.users u where u.id = v_r.user_id;
    if coalesce(v_confirmado, false) then
      raise exception 'Esta pessoa já ativou a conta. Se esqueceu a senha, ela deve usar "Esqueci minha senha" na tela de entrada.';
    end if;
  end if;
  if v_r.convidado_em is not null and v_r.convidado_em > now() - interval '2 minutes' then
    raise exception 'O convite acabou de ser enviado. Aguarde 2 minutos para reenviar.';
  end if;
  if (select count(*) from public.portal_registros g where g.acao = 'gestao_convite' and g.created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Muitos convites em pouco tempo. Tente de novo mais tarde.';
  end if;
  update public.representantes set convite_liberado_ate = now() + interval '10 minutes', convidado_em = now() where id = p_id;
  insert into public.portal_registros (user_id, representante_id, acao, alvo) values ((select auth.uid()), p_id, 'gestao_convite', v_r.email);
  return jsonb_build_object('email', v_r.email, 'nome', v_r.nome);
end $$;

create or replace function privado.gestao_fechar_convite(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_gestao();
  update public.representantes set convite_liberado_ate = null, convidado_em = null where id = p_id and user_id is null;
end $$;

create or replace function privado.gestao_encerrar_sessoes(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  perform privado.exigir_gestao();
  select r.user_id into v_user from public.representantes r where r.id = p_id;
  if v_user is null then raise exception 'Esta pessoa ainda não tem conta ativa.'; end if;
  if v_user = (select auth.uid()) then raise exception 'Para encerrar as suas sessões, use "Sair de todos os aparelhos" em Minha conta.'; end if;
  delete from auth.sessions s where s.user_id = v_user;
  insert into public.portal_registros (user_id, representante_id, acao) values ((select auth.uid()), p_id, 'gestao_sessoes');
end $$;

-- Quem perdeu o celular: remove a verificação em duas etapas e derruba as sessões. A pessoa entra com a senha e configura de novo.
create or replace function privado.gestao_redefinir_etapa(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  perform privado.exigir_gestao();
  select r.user_id into v_user from public.representantes r where r.id = p_id;
  if v_user is null then raise exception 'Esta pessoa ainda não tem conta ativa.'; end if;
  if v_user = (select auth.uid()) then raise exception 'Peça a outro gestor para redefinir a sua verificação.'; end if;
  delete from auth.sessions s where s.user_id = v_user;
  delete from auth.mfa_factors f where f.user_id = v_user;
  insert into public.portal_registros (user_id, representante_id, acao) values ((select auth.uid()), p_id, 'gestao_etapa');
end $$;

create or replace function privado.gestao_remover_representante(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.representantes;
begin
  perform privado.exigir_gestao();
  select * into v_r from public.representantes r where r.id = p_id for update;
  if not found then raise exception 'Cadastro não encontrado.'; end if;
  if v_r.user_id is not null and v_r.user_id = (select auth.uid()) then raise exception 'Você não pode remover o seu próprio cadastro.'; end if;
  if exists (select 1 from public.pedidos d where d.representante_id = p_id) then
    raise exception 'Este cadastro tem pedidos registrados. Suspenda o acesso em vez de remover.';
  end if;
  delete from public.representantes r where r.id = p_id;
  if v_r.user_id is not null then
    delete from auth.users u where u.id = v_r.user_id;
  end if;
  insert into public.portal_registros (user_id, acao, alvo) values ((select auth.uid()), 'gestao_remocao', v_r.email);
end $$;

grant execute on function privado.portal_inicio(), privado.portal_registrar(text, text), privado.portal_enviar_pedido(jsonb),
  privado.portal_cancelar_pedido(uuid), privado.exigir_gestao(), privado.gestao_resumo(), privado.gestao_representantes(),
  privado.gestao_salvar_representante(jsonb), privado.gestao_liberar_convite(uuid), privado.gestao_fechar_convite(uuid),
  privado.gestao_encerrar_sessoes(uuid), privado.gestao_redefinir_etapa(uuid), privado.gestao_remover_representante(uuid)
  to authenticated;

-- ---------------------------------------------------------------------
-- Atalhos visíveis pela API (sem poder próprio; só para quem está logado)
-- ---------------------------------------------------------------------
create or replace function public.portal_inicio() returns jsonb
language sql security invoker set search_path = '' as $$ select privado.portal_inicio() $$;
create or replace function public.portal_registrar(p_acao text, p_alvo text default null) returns void
language sql security invoker set search_path = '' as $$ select privado.portal_registrar(p_acao, p_alvo) $$;
create or replace function public.portal_enviar_pedido(p jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select privado.portal_enviar_pedido(p) $$;
create or replace function public.portal_cancelar_pedido(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select privado.portal_cancelar_pedido(p_id) $$;
create or replace function public.gestao_resumo() returns jsonb
language sql stable security invoker set search_path = '' as $$ select privado.gestao_resumo() $$;
create or replace function public.gestao_representantes() returns jsonb
language sql stable security invoker set search_path = '' as $$ select privado.gestao_representantes() $$;
create or replace function public.gestao_salvar_representante(p jsonb) returns uuid
language sql security invoker set search_path = '' as $$ select privado.gestao_salvar_representante(p) $$;
create or replace function public.gestao_liberar_convite(p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select privado.gestao_liberar_convite(p_id) $$;
create or replace function public.gestao_fechar_convite(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select privado.gestao_fechar_convite(p_id) $$;
create or replace function public.gestao_encerrar_sessoes(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select privado.gestao_encerrar_sessoes(p_id) $$;
create or replace function public.gestao_redefinir_etapa(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select privado.gestao_redefinir_etapa(p_id) $$;
create or replace function public.gestao_remover_representante(p_id uuid) returns void
language sql security invoker set search_path = '' as $$ select privado.gestao_remover_representante(p_id) $$;

-- Troca todos os itens de uma tabela de preços de uma vez (roda com as permissões de quem chama).
create or replace function public.gestao_substituir_itens(p_tabela uuid, p_itens jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_n integer;
begin
  perform privado.exigir_gestao();
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 5000 then raise exception 'Lista de itens inválida (até 5.000 linhas).'; end if;
  delete from public.tabela_preco_itens t where t.tabela_id = p_tabela;
  insert into public.tabela_preco_itens (tabela_id, produto_slug, descricao, embalagem, unidade_venda, qtd_minima, preco)
  select p_tabela, (select pr.slug from public.produtos pr where pr.slug = nullif(i ->> 'produto_slug', '')),
         btrim(i ->> 'descricao'), coalesce(btrim(i ->> 'embalagem'), ''), coalesce(nullif(btrim(i ->> 'unidade_venda'), ''), 'unidade'),
         coalesce(nullif(i ->> 'qtd_minima', '')::integer, 1), (i ->> 'preco')::numeric
  from jsonb_array_elements(p_itens) i;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.portal_inicio(), public.portal_registrar(text, text), public.portal_enviar_pedido(jsonb), public.portal_cancelar_pedido(uuid),
  public.gestao_resumo(), public.gestao_representantes(), public.gestao_salvar_representante(jsonb), public.gestao_liberar_convite(uuid),
  public.gestao_fechar_convite(uuid), public.gestao_encerrar_sessoes(uuid), public.gestao_redefinir_etapa(uuid),
  public.gestao_remover_representante(uuid), public.gestao_substituir_itens(uuid, jsonb) from public, anon;
grant execute on function public.portal_inicio(), public.portal_registrar(text, text), public.portal_enviar_pedido(jsonb), public.portal_cancelar_pedido(uuid),
  public.gestao_resumo(), public.gestao_representantes(), public.gestao_salvar_representante(jsonb), public.gestao_liberar_convite(uuid),
  public.gestao_fechar_convite(uuid), public.gestao_encerrar_sessoes(uuid), public.gestao_redefinir_etapa(uuid),
  public.gestao_remover_representante(uuid), public.gestao_substituir_itens(uuid, jsonb) to authenticated, service_role;

-- O representante marca o andamento dos contatos encaminhados a ele.
create or replace function privado.portal_atualizar_lead(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rep uuid := (select privado.meu_id());
begin
  if v_rep is null then raise exception 'Acesso não liberado.' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('em_contato', 'convertido', 'sem_interesse') then raise exception 'Situação inválida.'; end if;
  update public.parceiros_leads set status = p_status where id = p_id and representante_id = v_rep;
  if not found then raise exception 'Este contato não está mais com você.'; end if;
end $$;
grant execute on function privado.portal_atualizar_lead(uuid, text) to authenticated;
create or replace function public.portal_atualizar_lead(p_id uuid, p_status text) returns void
language sql security invoker set search_path = '' as $$ select privado.portal_atualizar_lead(p_id, p_status) $$;
revoke all on function public.portal_atualizar_lead(uuid, text) from public, anon;
grant execute on function public.portal_atualizar_lead(uuid, text) to authenticated, service_role;
