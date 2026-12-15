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

### Hospedagem atual do domínio, por FTP (Softmig)

`HOSPEDAGEM=ftp SITE_URL=https://dularlimpeza.com.br node build.mjs` gera o site para a hospedagem comum, sem o `_headers`:

- `.htaccess` (Apache ou LiteSpeed): mesmas regras de segurança e cache do `_headers`, HTTPS e endereço sem www, página 404 e redirecionamento dos endereços do WordPress antigo (`/index.php/...`) para as páginas novas;
- o `.htaccess` também recusa (403) qualquer arquivo de programa que exista no servidor (.php, .phtml, .phar, .pl, .py, .cgi, .sh, .asp, .jsp), arquivos escondidos (menos /.well-known) e arquivos de configuração. O site não tem programa nenhum: se alguém conseguir colocar um lá, ele não roda. Os endereços antigos /index.php/... continuam redirecionando, porque a regra só vale para arquivos que existem;
- `representante/.htaccess`: política própria do portal, sem cache e fora dos buscadores;
- `web.config` (Windows/IIS): cabeçalhos de segurança, página inicial e tipos de arquivo. O Apache bloqueia o acesso a ele.

O endereço sem www segue o site antigo, que já está indexado assim. Se o site der erro 500 ou "redirecionamentos demais" logo depois do envio, apague o `.htaccess` do servidor: o site continua funcionando, só sem os cabeçalhos extras.

## Medição (GA4, Google Ads e pixel da Meta)

Desligada até a DULAR mandar os IDs. Para ligar, defina no build e publique de novo:

| Variável | Formato | Quem gera |
| --- | --- | --- |
| `GA4_ID` | `G-XXXXXXX` | DULAR, ao criar o GA4 |
| `GADS_ID` | `AW-1234567890` | Eric, na conta do Google Ads |
| `GADS_ROTULO_CADASTRO`, `GADS_ROTULO_WHATSAPP`, `GADS_ROTULO_CONTATO` | rótulo de cada conversão | Eric, ao criar as conversões |
| `META_PIXEL_ID` | só números | portfólio da DULAR na Meta |
| `META_DOMAIN_VERIFICATION` | código da meta-tag | portfólio da DULAR na Meta |

Com qualquer um dos três IDs, o build:

- põe `assets/medicao.js` nas páginas do site (nunca no portal do representante nem na prévia);
- abre a política de segurança (CSP) só para os endereços do Google e da Meta que estiverem ligados;
- cita as ferramentas no aviso de cookies e na página Privacidade e cookies.

O `medicao.js` só carrega as ferramentas depois do "Aceitar todos". Eventos: `view_item` e ViewContent nas páginas de produto; `generate_lead`, conversão de cadastro e Lead no cadastro de distribuidor; `clique_whatsapp`, conversão de WhatsApp e Contact no clique em qualquer link de WhatsApp; `contato_enviado` (conversão só quando o motivo é "Mercado ou varejo" ou "Distribuidor ou licitação"); `clique_telefone`; `candidatura_enviada` (só no GA4). Nenhum dado digitado nos formulários vai para o Google ou a Meta. Sinais do Google e personalização de anúncios no GA4 ficam desligados. Teste: gere o build de teste com IDs falsos (`GA4_ID=G-TESTE12345 GADS_ID=AW-1234567890 GADS_ROTULO_CADASTRO=CadAstro123 GADS_ROTULO_WHATSAPP=WhAtsApp123 GADS_ROTULO_CONTATO=CoNtAto123 META_PIXEL_ID=123456789012345 SUPABASE_URL=http://127.0.0.1:8799 SUPABASE_PUBLISHABLE_KEY=chave-de-teste OUT=.teste-dist node build.mjs`), sirva com `node ferramentas/portal/mock-portal.cjs .teste-dist` e rode `node ferramentas/teste-medicao.cjs`.

## Pendências conhecidas

Situação em 15/12/2026, com as respostas da DULAR:

- Aviso de cookies e Política de Privacidade aprovados pelo jurídico da DULAR (15/12). E-mail do encarregado de dados confirmado: dpo@dular.com.br.
- Fichas técnicas: falta a do Limpador Perfumado. A ficha do sabonete líquido que chegou em 15/12 (revisão de 2022) traz números de processo na Anvisa de 2021 e outro fabricante, diferentes dos rótulos de 2023: fica fora do site até a DULAR confirmar qual vale.
- Redes: a DULAR não tem YouTube (o ícone saiu). Faltam os endereços do Facebook, do LinkedIn e do TikTok.
- Linha Premium (Saponáceo, Limpa Cozinha, Limpa Banheiro, Limpa Box, Limpa Grelhas): não entra, a pedido da DULAR.
- Em andamento na DULAR: planilha dos pontos de venda com endereço, lista de representantes, fotos com o rótulo novo do Azul Intenso 2 L e do Encanto 2 L, acesso ao painel do domínio.
- Sem resposta ainda: ok final na Versão 1, linha do tempo da Nossa História, endereço que vale no site.
- O número do atalho de WhatsApp é o do rótulo (atendimento ao consumidor) e aguarda confirmação da DULAR.

## Versão imersiva e formatos

A página inicial (`inicioC` em `build.mjs`) tem cenas ligadas à rolagem. O motor fica em `assets/imersao.js` e os estilos no último bloco de `assets/site.css`. Um script curto no `<head>` grava em `<html data-formato>` o formato da tela:

- `celular` (até 699 px): barra de atalhos embaixo, três embalagens na capa, fileiras para deslizar, linha do tempo em pé.
- `tablet` (de 700 a 1099 px, qualquer tela de toque ou janela com menos de 600 px de altura): cartões para deslizar de lado, grades largas, menu em duas colunas.
- `computador` (1100 px ou mais, com mouse): capa, amaciantes e "Do tanque à gôndola" ficam presos enquanto a rolagem conduz a cena.

Quem pede menos movimento no sistema recebe a mesma página sem cenas presas e sem animação. Sem JavaScript o conteúdo continua todo visível.

Seções da capa que só aparecem na prévia enquanto o material não chega: vídeo institucional (`assets/video/institucional.mp4`, com `institucional.jpg` de capa opcional) e Gente DULAR, em Nossa História.

## Fontes

As duas fontes vão junto com o site, em `assets/fontes/`, e nada é pedido ao Google Fonts (nem na geração, nem no navegador de quem visita):

- **Poppins** (textos e títulos da página inicial): arquivos gerados por `ferramentas/fontes.py`, só com os caracteres do português. O arquivo Bold atende os pesos 600 e 700.
- **Fraunces** (títulos das páginas de conteúdo): `fraunces.woff2`, fonte variável (pesos 100 a 900, tamanho óptico automático), copiada sem alteração do pacote npm `@fontsource-variable/fraunces@5.3.1` (`files/fraunces-latin-opsz-normal.woff2`). As páginas que usam a Fraunces no título principal pré-carregam o arquivo.

As duas têm a licença SIL Open Font License 1.1 (a da Fraunces está em `assets/fontes/LICENCA-Fraunces.txt`).

## Vídeos dos produtos

Basta salvar o arquivo em `assets/video/<slug>.mp4` (16:9) e gerar o site de novo: o vídeo entra na página do produto. Um `assets/video/<slug>.jpg` com o mesmo nome vira a imagem de capa do vídeo.

## Onde encontrar e mapa

A página `/onde-encontrar/` tem um localizador com mapa interativo dentro do site (zoom com a roda do mouse ou com dois dedos, arrastar, pinos, busca por cidade ou CEP).

- **Pontos de venda**: `assets/lojas.json`, gerado por `python3 ferramentas/lojas.py caminho/Parceiros.xls` (a planilha fica no Drive da DULAR e não entra no repositório). Só entram nomes de comércio de Minas Gerais e do Espírito Santo; pessoa física, CPF, CNPJ, fornecedor e anotação interna ficam de fora. Hoje a planilha só tem nome e cidade, então os pinos são por cidade.
- **Endereços**: quando a DULAR devolver a planilha preenchida (nome fantasia, endereço, bairro, CEP, telefone, "Mostrar no site? (S/N)" e, se tiver, latitude e longitude), rode `python3 ferramentas/lojas.py caminho/Parceiros.xls --enderecos caminho/planilha.xlsx`. As lojas com posição ganham pino próprio, com endereço, telefone e "Como chegar".
- **Motor do mapa**: MapLibre GL JS 6.22.0 (BSD-3-Clause), em `assets/vendor/maplibre/` (ver `LEIA-ME.txt` da pasta). Não há chave de API nem conta em serviço de mapas.
- **Mapa de ruas** (site publicado): dados do OpenStreetMap servidos pelo OpenFreeMap, com as cores da DULAR (`assets/mapa/ruas.json`, gerado por `ferramentas/mapa_ruas.py`). O endereço vem de `MAPA_RUAS` (padrão `https://tiles.openfreemap.org/planet`; vazio desliga). O OpenFreeMap é gratuito e não tem garantia de disponibilidade.
- **Mapa de base** (reserva e prévia): estados, municípios de MG e ES, rodovias, rios e cidades, dentro do próprio site (`assets/mapa/base.json`, `municipios.json`, `sedes.json` e `area.json`, gerados por `ferramentas/mapa_base.py` a partir do Natural Earth e da malha do IBGE). Entra sozinho quando o mapa de ruas não responde.
- **Sem mapa**: se o navegador não tiver WebGL, ou se o mapa não terminar de abrir em 40 segundos, a página avisa e a lista de cidades e a busca continuam funcionando.
- **CEP**: consultado na AwesomeAPI e, se ela não responder, no ViaCEP; sem os dois, vale a tabela de faixas de CEP embutida.
- **Créditos**: o mapa mostra "© OpenStreetMap" (ruas) ou "Natural Earth e IBGE" (base), como as licenças pedem.
- **Teste**: `node ferramentas/teste-mapa.cjs` (com `--ruas`, confere também o mapa de ruas ao vivo).

## Prévia para aprovação

`node build.mjs && node previa.mjs` gera `previa/`: todas as páginas num único `index.html`, com os formulários desligados. É o que vai para o artefato de prévia enviado à DULAR.

Na prévia o motor do mapa não vai junto: ele é carregado de `cdn.jsdelivr.net` (endereço aceito pelo visor de artefatos; `MOTOR_MAPA` troca o endereço para testes locais) e o mapa abre no modo de base, porque o visor não deixa buscar o mapa de ruas em outro site. Ícones, manifesto e imagens de compartilhamento também ficam fora da prévia.

## Fotos dos produtos

As fotos ficam em `assets/img/<slug>.webp`: recorte com fundo transparente das fotos originais de estúdio do Drive da DULAR, com 960 px no lado maior. `data/fotos.json` guarda largura e altura de cada uma. Produto sem foto aparece com o nome no lugar da imagem.

O recorte é feito por `ferramentas/recorte_fino.py` (refeito em 12/12/2026), na foto original em resolução cheia: máscara por rede neural (IS-Net, do pacote rembg), contorno guiado pela própria foto, descontaminação do branco do estúdio na borda (sem auréola em fundo colorido) e redução com alfa pré-multiplicado. `data/recortes.json` registra, para cada foto, o arquivo de origem no Drive (nome e id) e os ajustes que ela pediu: `furos` abre a alça vazada que a rede fechou e `realce` recupera o ombro de plástico transparente dos galões. Também lista as `copias` (foto principal do produto que repete a foto de uma embalagem). Para refazer: baixe os originais do Drive como `<pasta>/<nome>.jpg` e rode `python3 ferramentas/recorte_fino.py --todos <pasta>` (ou só alguns nomes no fim). O modelo `isnet-general-use.onnx` (github.com/danielgatis/rembg, versão v0.0.0) fica fora do repositório; a variável `MODELOS` aponta a pasta.

## Catálogo em seletor, documentos e formulários (dezembro de 2026)

- **Produtos**: `/produtos/` abre com o seletor (linha ou ambiente) e a prateleira da linha escolhida. Cada produto tem a sua página, com o seletor compacto no topo e a página completa logo abaixo. O seletor e a página saem de `explorador()` e `produto()` em `build.mjs`; os comportamentos ficam em `assets/produtos.js`.
- **Fotos por embalagem**: `data/variantes.json` liga cada produto às suas fotos (`f` é o nome do arquivo em `assets/img`, `emb` a embalagem, `v` a versão). `data/fotos.json` guarda largura e altura. Para incluir fotos novas: registre a origem em `data/recortes.json`, rode o recorte e ligue a foto ao produto em `data/variantes.json`.
- **Dados técnicos**: `data/produtos.json` leva, além dos textos, `tec` (aspecto, cor, odor, pH, princípio ativo e validade, tirados das fichas técnicas e FDS), `selos` (frases do rótulo), `dil` (diluição do rótulo, usada na calculadora) e `grade` (tabela de tamanhos).
- **Documentos**: os PDFs de FDS e ficha técnica ficam em `assets/docs` e estão listados em `data/documentos.json`. A prévia não leva os PDFs.
- **Redes sociais**: os ícones vêm do Font Awesome Free (licença CC BY 4.0, crédito dentro de cada arquivo em `assets/redes`). Os endereços entram pelas variáveis `URL_FACEBOOK`, `URL_INSTAGRAM`, `URL_LINKEDIN` e `URL_TIKTOK`. Sem endereço, o ícone aparece sem link e a geração avisa.
- **Onde encontrar**: `assets/mapa.js` desenha o mapa do Brasil e resolve o CEP. O contorno dos estados vem do pacote público Datamaps (MIT), carregado do cdnjs; para tirar essa dependência, salve o TopoJSON em `assets/brasil.json` e a geração passa a usar o arquivo local. No site publicado o CEP é consultado na AwesomeAPI e, se ela falhar, no ViaCEP; a prévia usa só a tabela de faixas de CEP. As lojas aprovadas pela DULAR entram em `data/lojas.json`, no formato `[nome, bairro, cidade, UF]`.
- **Formulários**: nome, e-mail, telefone e cidade são obrigatórios em todos, no site e no banco. O Trabalhe Conosco grava na tabela `candidaturas` e envia o currículo (PDF, DOC ou DOCX até 5 MB) para o bucket privado `curriculos` do Supabase, ou guarda o link informado.
- **Auditoria**: `python3 ferramentas/auditoria.py` confere títulos, descrições, links, âncoras, ids, rótulos de campos e pesos em `dist/`.

## Geração, prévia e publicação (revisão de 05/12/2026)

- `node build.mjs` gera `dist/` com 29 páginas, `sitemap.xml` (com a data real de alteração de cada página, guardada em `data/lastmod.json`), `robots.txt` e `_headers` (CSP por hash, HSTS, cache) para Cloudflare Pages ou Netlify. Publique a pasta `dist/` inteira.
- A geração só usa a internet para ler os produtos publicados no Supabase; sem resposta (ou com `SEM_REDE=1` em ambiente sem rede), usa `data/produtos.json`. Fontes, mapa de base e motor do mapa já estão no repositório.
- Variáveis: `SITE_URL` (endereço final, com ou sem www), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `MAPA_RUAS`, `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `URL_FACEBOOK`, `URL_INSTAGRAM`, `URL_LINKEDIN`, `URL_TIKTOK`. No site publicado só aparecem as redes com endereço.
- `node previa.mjs` faz uma geração própria (`PREVIA=1`, pasta `.previa-dist/`) e junta tudo em `previa/index.html`. Só a prévia mostra os espaços reservados (filme, vídeos, Gente DULAR) e as redes ainda sem endereço.
- Conferências: `python3 ferramentas/auditoria.py` (estrutura e SEO de todas as páginas) e `python3 ferramentas/purga_css.py` (regras de CSS sem uso; `--aplicar` remove).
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
node ferramentas/portal/mock-portal.cjs .teste-dist &
node ferramentas/portal/teste-portal.cjs     # precisa do Playwright instalado
```

O servidor de teste imita o Supabase com dados inventados e serve o site com os cabeçalhos de produção. O roteiro confere 96 pontos: login, troca de senha, convite, duas etapas, pedido com preço por volume, downloads, gestão, inatividade e telas no celular.

**Para ligar em produção** (feito por quem administra a conta Supabase da DULAR): desligar o cadastro público, pôr o mínimo de senha em 12, ligar a verificação em duas etapas (TOTP), configurar o envio de e-mails (SMTP próprio), cadastrar o endereço do site nas URLs de retorno e trocar os modelos de e-mail para português. O passo a passo está no guia de ativação entregue com o projeto. Na prévia de aprovação o portal abre com dados de exemplo (`assets/portal-demo.js`, que não entra no site publicado).

## SEO, ícones e compartilhamento (dezembro de 2026)

- **Título e descrição** de cada página saem do `build.mjs`. Nas páginas de produto o título leva nome, marca, embalagens e, quando há ficha de segurança, "FISPQ/FDS" (o nome antigo ainda é o mais procurado); a descrição junta frases inteiras do cadastro do produto, sem cortar no meio, em até 158 caracteres.
- **Dados estruturados** (JSON-LD): `Organization` e `WebSite` na página inicial, `ItemList` no catálogo, `Product` em cada produto (marca, fabricante, fotos, embalagens, versões e situação na Anvisa), `BreadcrumbList` nas páginas internas e `FAQPage` no Dular Responde. Não há preço nem avaliação porque o site não vende nem coleta notas: por isso o Google não mostra preço ou estrelas no resultado, e o teste de resultados avançados aponta "sem oferta" nos produtos. É esperado.
- **Mapa do site**: `sitemap.xml` lista as páginas indexáveis, com a data da última mudança de conteúdo (`data/lastmod.json`) e as fotos de cada produto. `robots.txt` aponta para ele.
- **Verificação nos buscadores**: `GOOGLE_SITE_VERIFICATION` e `BING_SITE_VERIFICATION` colocam o código na página inicial. O Search Console também aceita a verificação por DNS, que é a mais estável.
- **Ícones**: a pasta `raiz/` (copiada para a raiz do site) tem `favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `icone-192.png`, `icone-512.png` e `site.webmanifest`. O desenho é o símbolo da marca (a casinha e o sol), nas medidas e cores do Manual de Marca, que prevê esse uso. Para refazer: `python3 ferramentas/icones.py` (precisa do `rsvg-convert`).
- **Imagem de compartilhamento**: `assets/og.jpg` é a geral; cada produto com foto tem a sua em `assets/og/<slug>.jpg` (1200×630), que aparece quando o link é enviado no WhatsApp ou em rede social. Para refazer depois de trocar fotos ou nomes: `node ferramentas/og.cjs` (precisa do Playwright).
- **O que o código não resolve**: posição no Google depende também de tempo, de concorrência e de sinais de fora do site (links de outros sites, Perfil da Empresa no Google, buscas pela marca). O site sai pronto para ser rastreado e entendido; não existe garantia de posição.
