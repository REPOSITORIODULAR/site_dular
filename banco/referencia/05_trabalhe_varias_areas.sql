-- Substituída pela 06_trabalhe_areas_completas.sql em 12/12/2026 (lista completa de áreas, com Financeiro).
-- Aplicada em 12/12/2026 (migração candidaturas_varias_areas).
-- Trabalhe Conosco: a pessoa pode marcar mais de uma área de interesse (pedido da DULAR em 11/12/2026).
-- As áreas chegam numa só coluna de texto, separadas por ", ", e cada uma precisa estar na lista oficial.
alter table public.candidaturas drop constraint if exists candidaturas_area_check;
alter table public.candidaturas add constraint candidaturas_area_check check (
  char_length(area) <= 120
  and cardinality(string_to_array(area, ', ')) between 1 and 6
  and string_to_array(area, ', ') <@ array['Produção', 'Qualidade', 'Logística e entrega', 'Comercial', 'Administrativo', 'Outra']::text[]
);
comment on column public.candidaturas.area is 'Áreas de interesse marcadas no Trabalhe Conosco, separadas por vírgula e espaço (ex.: Produção, Qualidade).';
