# Painel Petit Chellit — standalone

Pasta pronta pra subir no mesmo projeto Vercel do site (petit-chellit-site),
sem precisar logar no Claude. Ela só acrescenta arquivos — não mexe no que já
existe no site.

## O que tem aqui

- `dashboard/index.html` — a página do painel (mobile-first), fica em
  `petit-chellit-site.vercel.app/dashboard`
- `api/dashboard-data.js` — função serverless que consulta o Notion ao vivo
  (sempre que alguém abre a página) e devolve os números já calculados
- `package.json` — só pra fixar a versão do Node

## Passo a passo pra publicar

1. **Arraste esta pasta inteira** (junto com os arquivos que já existem no
   site) pro mesmo projeto no painel da Vercel — do jeito que vocês já fazem
   o deploy hoje (drag-and-drop).

2. **Configure a variável de ambiente** (uma vez só): no projeto na Vercel,
   vá em **Settings → Environment Variables** e adicione:

   - Nome: `NOTION_TOKEN`
   - Valor: o "Internal Integration Secret" da integração **Painel Petit
     Chellit** (Notion → Configurações → Conexões → Painel Petit Chellit →
     mostrar/copiar o secret)
   - Marque pelo menos o ambiente **Production**

   Depois de salvar, faça um novo deploy (a Vercel só aplica env vars novas
   em deploys feitos depois de configurá-las).

3. Pronto. Henry acessa `petit-chellit-site.vercel.app/dashboard` no celular
   dele, sem precisar de login no Claude.

## Sobre a atualização dos dados

A página busca os dados do Notion a cada vez que é aberta (não fica guardando
cache de um dia pra outro), então qualquer coisa que o Henry preencher
aparece na hora seguinte que alguém abrir o painel — já cobre de sobra o "pelo
menos a cada 24h" combinado.

## Se a integração ainda não tiver acesso às 5 bases

A função usa estas bases do Notion: 🌽 Matéria-prima, 📦 Estoque,
💰 Fluxo de Caixa, 🏭 Produção. (A base 🎪 Feiras ainda não é usada nesta
versão.) Se faltar conectar alguma, abra a base no Notion → "•••" → More →
Connections → selecione "Painel Petit Chellit".
