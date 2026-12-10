# Site DULAR

Site institucional da DULAR Produtos de Limpeza (Versão 1).

## Como funciona

- `build.mjs` gera o site estático na pasta `dist/`. Não há dependências para instalar.
- Os produtos publicados são lidos do Supabase na hora da geração. Se a rede falhar, o gerador usa `data/produtos.json`.
- Os formulários de contato e de distribuidor gravam direto no Supabase (tabelas `contatos` e `parceiros_leads`). O banco só aceita inserção pelo site, nunca leitura.

## Gerar o site

```
node build.mjs
```

## Publicar

Em qualquer hospedagem de site estático:

- Comando de build: `node build.mjs`
- Pasta de saída: `dist`
- Versão do Node: 20 ou mais recente

Variáveis opcionais: `SITE_URL` (endereço final do site), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `WHATS` (número do atalho de WhatsApp, só dígitos com 55 na frente; vazio desliga o atalho) e `HOME_OPCAO` (`a` ou `b` trazem de volta as capas anteriores; sem ela vale a versão imersiva).

Depois de publicar ou despublicar um produto no Supabase, gere o site de novo para a mudança aparecer.

## Pendências conhecidas

- Os PDFs de FDS e fichas técnicas ainda não estão disponíveis para download.
- O texto final da política de privacidade aguarda a revisão jurídica da DULAR.
- A área do representante entra na fase 2.
- Foto e número da Anvisa do Amaciante Concentrado; recorte manual da foto do Amaciante Encanto.
- O número do atalho de WhatsApp é o do rótulo (atendimento ao consumidor) e aguarda confirmação da DULAR.

## Versão imersiva e formatos

A página inicial (`inicioC` em `build.mjs`) tem cenas ligadas à rolagem. O motor fica em `assets/imersao.js` e os estilos no último bloco de `assets/site.css`. Um script curto no `<head>` grava em `<html data-formato>` o formato da tela:

- `celular` (até 699 px): barra de atalhos embaixo, três embalagens na capa, fileiras para deslizar, linha do tempo em pé.
- `tablet` (de 700 a 1099 px, qualquer tela de toque ou janela com menos de 600 px de altura): cartões para deslizar de lado, grades largas, menu em duas colunas.
- `computador` (1100 px ou mais, com mouse): capa, amaciantes e "Do tanque à gôndola" ficam presos enquanto a rolagem conduz a cena.

Quem pede menos movimento no sistema recebe a mesma página sem cenas presas e sem animação. Sem JavaScript o conteúdo continua todo visível.

Seções da capa que só aparecem na prévia enquanto o material não chega: vídeo institucional (`assets/video/institucional.mp4`, com `institucional.jpg` de capa opcional) e Gente DULAR, em Nossa História.

## Fontes

A Poppins é servida pelo próprio site, a partir de `assets/fontes/` (arquivos gerados por `ferramentas/fontes.py`; licença SIL Open Font License). O arquivo Bold atende os pesos 600 e 700. A Fraunces, dos títulos das páginas internas, ainda vem do Google Fonts.

## Vídeos dos produtos

Basta salvar o arquivo em `assets/video/<slug>.mp4` (16:9) e gerar o site de novo: o vídeo entra na página do produto. Um `assets/video/<slug>.jpg` com o mesmo nome vira a imagem de capa do vídeo.

## Onde encontrar e mapa

`assets/cidades.json` é gerado por `python3 ferramentas/cidades.py caminho/Parceiros.xls` (a planilha fica no Drive da DULAR e não entra no repositório). O arquivo público leva só o nome da cidade, a UF, um porte de 1 a 6 para o tamanho do ponto e a posição aproximada das cidades principais. Nome de cliente e contagem por cidade ou por estado não saem da planilha.

## Prévia para aprovação

`node build.mjs && node previa.mjs` gera `previa/`: todas as páginas num único `index.html`, com os formulários desligados. É o que vai para o artefato de prévia enviado à DULAR.

## Fotos dos produtos

As fotos ficam em `assets/img/<slug>.webp` (recorte com fundo transparente das fotos oficiais do Drive, feito com `ferramentas/recorte.py`). `data/fotos.json` guarda largura e altura de cada uma. Produto sem foto aparece com o nome no lugar da imagem.

## Catálogo em seletor, documentos e formulários (dezembro de 2026)

- **Produtos**: `/produtos/` abre com o seletor (linha ou ambiente) e a prateleira da linha escolhida. Cada produto tem a sua página, com o seletor compacto no topo e a página completa logo abaixo. O seletor e a página saem de `explorador()` e `produto()` em `build.mjs`; os comportamentos ficam em `assets/produtos.js`.
- **Fotos por embalagem**: `data/variantes.json` liga cada produto às suas fotos (`f` é o nome do arquivo em `assets/img`, `emb` a embalagem, `v` a versão). `data/fotos.json` guarda largura e altura. Para incluir fotos novas: recorte com `ferramentas/recorte.py`, salve em `assets/img` e registre nos dois arquivos (o script `ferramentas/dados_0412.py` mostra o caminho completo).
- **Dados técnicos**: `data/produtos.json` leva, além dos textos, `tec` (aspecto, cor, odor, pH, princípio ativo e validade, tirados das fichas técnicas e FDS), `selos` (frases do rótulo), `dil` (diluição do rótulo, usada na calculadora) e `grade` (tabela de tamanhos).
- **Documentos**: os PDFs de FDS e ficha técnica ficam em `assets/docs` e estão listados em `data/documentos.json`. A prévia não leva os PDFs.
- **Redes sociais**: os ícones vêm do Font Awesome Free (licença CC BY 4.0, crédito dentro de cada arquivo em `assets/redes`). Os endereços entram pelas variáveis `URL_FACEBOOK`, `URL_INSTAGRAM`, `URL_LINKEDIN`, `URL_YOUTUBE` e `URL_TIKTOK`. Sem endereço, o ícone aparece sem link e a geração avisa.
- **Onde encontrar**: `assets/mapa.js` desenha o mapa do Brasil e resolve o CEP. O contorno dos estados vem do pacote público Datamaps (MIT), carregado do cdnjs; para tirar essa dependência, salve o TopoJSON em `assets/brasil.json` e a geração passa a usar o arquivo local. No site publicado o CEP é consultado na AwesomeAPI e, se ela falhar, no ViaCEP; a prévia usa só a tabela de faixas de CEP. As lojas aprovadas pela DULAR entram em `data/lojas.json`, no formato `[nome, bairro, cidade, UF]`.
- **Formulários**: nome, e-mail, telefone e cidade são obrigatórios em todos, no site e no banco. O Trabalhe Conosco grava na tabela `candidaturas` e envia o currículo (PDF, DOC ou DOCX até 5 MB) para o bucket privado `curriculos` do Supabase, ou guarda o link informado.
- **Auditoria**: `python3 ferramentas/auditoria.py` confere títulos, descrições, links, âncoras, ids, rótulos de campos e pesos em `dist/`.

## Geração, prévia e publicação (revisão de 05/12/2026)

- `node build.mjs` gera `dist/` com 29 páginas, `sitemap.xml` (com a data real de alteração de cada página, guardada em `data/lastmod.json`), `robots.txt` e `_headers` (CSP por hash, HSTS, cache) para Cloudflare Pages ou Netlify. Publique a pasta `dist/` inteira.
- Com internet, a geração baixa a fonte Fraunces e o contorno do mapa do Brasil e passa a servir os dois pelo próprio site (o visitante não acessa Google Fonts nem cdnjs). Sem internet, mantém os endereços externos. `SEM_REDE=1` pula essa tentativa.
- Variáveis: `SITE_URL` (endereço final, com ou sem www), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `URL_FACEBOOK`, `URL_INSTAGRAM`, `URL_LINKEDIN`, `URL_YOUTUBE`, `URL_TIKTOK`. No site publicado só aparecem as redes com endereço.
- `node previa.mjs` faz uma geração própria (`PREVIA=1`, pasta `.previa-dist/`) e junta tudo em `previa/index.html`. Só a prévia mostra os espaços reservados (filme, vídeos, Gente DULAR) e as redes ainda sem endereço.
- Conferências: `python3 ferramentas/auditoria.py` (estrutura e SEO de todas as páginas) e `python3 ferramentas/purga_css.py` (regras de CSS sem uso; `--aplicar` remove).
- `python3 ferramentas/limpar_base.py casco|base <arquivo.webp>` tira o chão branco que sobra em recortes de produto.
- Banco: visitantes só inserem, campo a campo; a função `privado.limitar_envios` aceita um registro por envio e limita o volume por minuto e por dia em cada formulário.

## Portal do representante (dezembro de 2026)

A página `/representante/` é o portal com acesso individual. Ela não leva o cabeçalho, o rodapé nem os scripts do site: só `assets/portal.css`, `assets/portal.js` e `assets/portal-telas.js`. O arquivo `assets/portal-gestao.js` só é baixado quando quem entrou é da gestão da DULAR.

**O que tem**

- Representante: início com comunicados, tabelas de preço da própria região (com faixas por volume), pedido em três passos, meus pedidos, materiais de venda, documentos de licitação com validade, contatos encaminhados e minha conta.
- Gestão: painel, pedidos, representantes (com convite), regiões, tabelas de preço (arquivo e itens colados do Excel), materiais e documentos, comunicados, atendimento dos formulários do site e registros de acesso.

**Segurança, em resumo**

- A senha vai do campo direto para o Supabase Auth. O site não guarda, não registra e não envia senha a nenhum outro lugar. Mínimo de 12 caracteres, conferência com vazamentos conhecidos (só os 5 primeiros caracteres do resumo SHA-1 saem do navegador) e bloqueio de senhas óbvias.
- Ninguém cria conta sozinho: só por convite da gestão (função `portal-convite` mais um gatilho no banco).
- Verificação em duas etapas por aplicativo: obrigatória para a gestão, opcional para representantes.
- Sessão guardada só na aba, encerrada sozinha depois de 30 minutos sem uso; a gestão nunca fica com a sessão guardada no aparelho.
- Todas as regras de quem vê o quê ficam no banco (RLS). O navegador nunca decide preço nem acesso.
- A página tem política de conteúdo própria (`_headers`): só scripts do próprio site, sem estilo embutido, conexões só com o Supabase e com a conferência de senhas.

**Testar**

```
SUPABASE_URL=http://127.0.0.1:8799 SUPABASE_PUBLISHABLE_KEY=teste OUT=.teste-dist SEM_REDE=1 node build.mjs
node ferramentas/portal/mock-portal.js .teste-dist &
node ferramentas/portal/teste-portal.js     # precisa do Playwright instalado
```

O servidor de teste imita o Supabase com dados inventados e serve o site com os cabeçalhos de produção. O roteiro confere 96 pontos: login, troca de senha, convite, duas etapas, pedido com preço por volume, downloads, gestão, inatividade e telas no celular.

**Para ligar em produção** (feito por quem administra a conta Supabase da DULAR): desligar o cadastro público, pôr o mínimo de senha em 12, ligar a verificação em duas etapas (TOTP), configurar o envio de e-mails (SMTP próprio), cadastrar o endereço do site nas URLs de retorno e trocar os modelos de e-mail para português. O passo a passo está no guia de ativação entregue com o projeto. Na prévia de aprovação o portal abre com dados de exemplo (`assets/portal-demo.js`, que não entra no site publicado).
