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

Variáveis opcionais: `SITE_URL` (endereço final do site), `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`.

Depois de publicar ou despublicar um produto no Supabase, gere o site de novo para a mudança aparecer.

## Pendências conhecidas

- Logo oficial e fotos de produto ainda não entraram (o cabeçalho usa o nome em texto).
- Os PDFs de FDS e fichas técnicas ainda não estão disponíveis para download.
- O texto final da política de privacidade aguarda a revisão jurídica da DULAR.
- A área do representante entra na fase 2.

## Prévia para aprovação

`node build.mjs && node previa.mjs` gera `previa/`: todas as páginas num único `index.html`, com os formulários desligados. É o que vai para o artefato de prévia enviado à DULAR.

## Fotos dos produtos

As fotos ficam em `assets/img/<slug>.webp` (recorte com fundo transparente das fotos oficiais do Drive). `data/fotos.json` guarda largura e altura de cada uma. Produto sem foto aparece com o nome no lugar da imagem.
