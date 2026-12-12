-- Aplicada em 12/12/2026 (migração candidaturas_areas_completas).
-- Trabalhe Conosco: lista de áreas de interesse ampliada para todas as áreas de uma fábrica de produtos de limpeza
-- com centro de distribuição e transporte próprios (pedido do Eric em 12/12/2026: faltava Financeiro).
-- As áreas chegam numa só coluna de texto, separadas por ", " (nenhum nome de área leva vírgula).
alter table public.candidaturas drop constraint if exists candidaturas_area_check;
alter table public.candidaturas add constraint candidaturas_area_check check (
  char_length(area) <= 600
  and cardinality(string_to_array(area, ', ')) between 1 and 20
  and string_to_array(area, ', ') <@ array[
    'Produção e envase', 'Manutenção', 'Qualidade e laboratório', 'Desenvolvimento de produtos',
    'Almoxarifado e estoque', 'Logística e expedição', 'Transporte e motoristas', 'Compras e suprimentos',
    'Comercial e vendas', 'Representação comercial', 'Marketing e trade marketing', 'Atendimento ao cliente (SAC)',
    'Financeiro', 'Contabilidade e fiscal', 'Recursos humanos', 'Administrativo', 'Tecnologia da informação',
    'Segurança do trabalho e meio ambiente', 'Serviços gerais e portaria', 'Outra'
  ]::text[]
);
comment on column public.candidaturas.area is 'Áreas de interesse marcadas no Trabalhe Conosco, separadas por vírgula e espaço (ex.: Produção e envase, Financeiro).';
