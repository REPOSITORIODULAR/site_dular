# Banco de dados (Supabase, projeto `site-dular`)

O histórico completo do banco fica no próprio Supabase, em **Database → Migrations**: cada etapa aplicada guarda o SQL inteiro. Nada fica pendente.

| Etapa | O que faz |
| --- | --- |
| `fase1_catalogo_e_contatos` a `formularios_limites_e_curriculo_https` | Catálogo, documentos e formulários do site, com limites de envio |
| `extensoes_rede_e_agendador` | Liga `pg_net` e `pg_cron` |
| `portal_representante_tabelas` | Tabelas do portal: regiões, representantes, tabelas de preço e itens, materiais, comunicados, pedidos, registros |
| `portal_representante_regras_de_acesso` | Regras de acesso (RLS) e permissões por coluna de todas as tabelas do portal |
| `portal_representante_funcoes_convite_arquivos_e_rotinas` | Funções do portal e da gestão, cadastro só por convite, depósito privado de arquivos, retenção de 12 meses dos currículos |
| `portal_funcoes_sem_acesso_padrao` | Nenhuma função nasce executável por todos: só com permissão explícita |
| `portal_sessao_conferida_no_banco` | O banco só aceita tokens cuja sessão ainda existe: sair, trocar a senha ou ter as sessões encerradas vale na hora |

`referencia/` guarda uma cópia de leitura da etapa das funções (o SQL que vale é o do histórico do Supabase).

## Funções na nuvem (`supabase/functions/`)

| Função | Quem chama | Proteção |
| --- | --- | --- |
| `portal-convite` | Gestor logado, pelo portal | JWT do usuário; o banco confere gestor + verificação em duas etapas antes de qualquer envio |
| `rotina-retencao` | O próprio banco, todo dia às 3h17 | Token guardado no cofre do banco (Vault), conferido pelo banco |

## Como o acesso é decidido

- Visitante do site: só envia os três formulários e lê o catálogo publicado.
- Representante: vê as tabelas de preço das próprias regiões e dentro da vigência, os materiais publicados, os próprios pedidos e os contatos encaminhados a ele.
- Gestão: vê e altera tudo, sempre com a verificação em duas etapas cumprida na sessão.
- O preço de um pedido nunca vem do navegador: o banco escolhe a faixa de volume da tabela.
- Sessão encerrada não volta: cada consulta confere se a sessão do token ainda existe (`privado.sessao_viva()`).
- Ninguém cria conta sozinho: um gatilho em `auth.users` só aceita e-mails pré-cadastrados, com convite aberto há menos de 10 minutos, e sem senha pronta.

## Conferência

O roteiro de teste das regras (106 conferências, todas desfeitas ao final) está descrito no parecer técnico. Para repetir, peça a conferência do banco: ela roda dentro de uma transação e não deixa nada gravado.
