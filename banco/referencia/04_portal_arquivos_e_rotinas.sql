-- =====================================================================
-- Portal do representante: arquivos (depósito privado) e rotinas automáticas
-- =====================================================================

-- Depósito privado do portal: tabelas de preço, materiais de venda e documentos de licitação.
-- Nada de HTML nem SVG: só formatos de documento, planilha, apresentação, imagem e ZIP.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal', 'portal', false, 52428800, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint',
  'image/jpeg', 'image/png', 'image/webp', 'application/zip', 'application/x-zip-compressed'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Baixar: só o que a região do representante enxerga (mesma regra das tabelas). Enviar e remover: só a gestão.
-- Não existe regra de alteração: arquivo publicado não é sobrescrito; troca-se por um novo.
create policy "portal: baixar arquivos liberados" on storage.objects for select to authenticated
  using (bucket_id = 'portal' and ((select privado.e_admin()) or privado.pode_baixar(name)));
create policy "gestao: enviar arquivos do portal" on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (select privado.e_admin())
              and name ~ '^(tabelas|vendas|licitacao)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|xlsx|xls|csv|docx|doc|pptx|ppt|jpg|jpeg|png|webp|zip)$');
create policy "gestao: remover arquivos do portal" on storage.objects for delete to authenticated
  using (bucket_id = 'portal' and (select privado.e_admin()));

-- Currículos do Trabalhe Conosco: a gestão abre (link de 60 segundos) e remove.
create policy "gestao: abrir curriculos" on storage.objects for select to authenticated
  using (bucket_id = 'curriculos' and (select privado.e_admin()));
create policy "gestao: remover curriculos" on storage.objects for delete to authenticated
  using (bucket_id = 'curriculos' and (select privado.e_admin()));

-- ---------------------------------------------------------------------
-- Rotina de retenção: cadastros e currículos do Trabalhe Conosco saem depois de 12 meses,
-- como promete a Política de Privacidade. Os arquivos só podem ser apagados pela API de
-- arquivos, então quem executa é a função "rotina-retencao", chamada todo dia pelo banco.
-- O token que autoriza a chamada é gerado e guardado no cofre do banco; ninguém o vê.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'rotina_retencao') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'rotina_retencao', 'Token interno da rotina de retenção de currículos');
  end if;
end $$;

create or replace function privado.conferir_rotina(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_token is not null and char_length(p_token) = 64
     and exists (select 1 from vault.decrypted_secrets s where s.name = 'rotina_retencao' and s.decrypted_secret = p_token)
$$;
grant execute on function privado.conferir_rotina(text) to service_role;

create or replace function public.rotina_retencao_lista(p_token text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if not privado.conferir_rotina(p_token) then raise exception 'Não autorizado.' using errcode = '42501'; end if;
  return jsonb_build_object('arquivos', coalesce((
    select jsonb_agg(x.name) from (
      select o.name from storage.objects o
       where o.bucket_id = 'curriculos' and o.created_at < now() - interval '12 months'
       order by o.created_at limit 500) x), '[]'::jsonb));
end $$;

create or replace function public.rotina_retencao_apagar(p_token text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_n integer;
begin
  if not privado.conferir_rotina(p_token) then raise exception 'Não autorizado.' using errcode = '42501'; end if;
  delete from public.candidaturas c where c.created_at < now() - interval '12 months';
  get diagnostics v_n = row_count;
  insert into public.portal_registros (acao, alvo) values ('rotina_retencao', v_n::text);
  return v_n;
end $$;
revoke all on function public.rotina_retencao_lista(text), public.rotina_retencao_apagar(text) from public, anon, authenticated;
grant execute on function public.rotina_retencao_lista(text), public.rotina_retencao_apagar(text) to service_role;

create or replace function privado.rotina_retencao() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
begin
  select s.decrypted_secret into v_token from vault.decrypted_secrets s where s.name = 'rotina_retencao';
  if v_token is null then return; end if;
  perform net.http_post(
    url := 'https://iamtbvyerhnkvgitqwqh.supabase.co/functions/v1/rotina-retencao',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-rotina', v_token),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
end $$;

-- Todo dia às 3h17 (horário de Brasília): retenção dos currículos.
select cron.schedule('retencao-curriculos', '17 6 * * *', $$select privado.rotina_retencao()$$);
-- Todo dia 1º: o registro de acessos do portal guarda 24 meses.
select cron.schedule('limpeza-registros', '41 6 1 * *', $$delete from public.portal_registros where created_at < now() - interval '24 months'$$);
