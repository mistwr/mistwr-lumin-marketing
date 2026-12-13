# LUMIN Marketing

Marketing em piloto automático para pequenos negócios: **cola o URL → Brand DNA → auditoria e estratégia → ideias todas as noites → swipe no telemóvel → publica e mede.**

Stack: Next.js 15 · Supabase (Postgres, Auth, Storage) · Netlify (site + worker em background + cron) · OpenAI (texto, imagem, voz) · Wan 2.2 no fal.ai (vídeo).

## O que faz

| Área | Funções |
|---|---|
| Brand DNA | Lê o site (Shopify/WooCommerce/JSON-LD incluídos): logo, cores, fontes, produtos com foto e preço, tom, público, dores, diferenciais. Tudo editável. |
| Auditoria e estratégia | Pontuação 0-100, lacunas, canais, pilares de conteúdo e plano de 4 semanas. |
| Clone | Referência (36 formatos vencedores, upload próprio, criativo da biblioteca ou anúncio de concorrente) → a IA analisa a imagem → prompts com a tua marca → imagem com o produto real e o logo. |
| Imagem | Criar, Clone, URL → imagem, carrossel, variações, editar com instrução, traduzir mantendo o design (mais de 99 línguas). |
| Vídeo | 6 motores, os mesmos do LUMIN Studio e com a mesma FAL_KEY: Wan 2.2 (predefinido), LTX-2.3, Grok Imagine, Kling 3.0 Standard e Pro, Veo 3.1. Criar, UGC (pessoa a falar com lábios sincronizados, speech-to-video), imagem → vídeo, URL → vídeo, clone, variações, tradução. Voz OpenAI. |
| Anúncio multi-cena | Do LUMIN Studio: guião → ator com cara fixa (Nano Banana Pro) → cada cena com o mesmo ator, o produto e o logo (Nano Banana Pro Edit) → vídeo por cena → voz ElevenLabs ou OpenAI por cena → montagem final. Dá para refazer uma cena sozinha. Edição e prolongamento de vídeos com o Grok Imagine. |
| Email | Criar, Swipe (4 opções), clone (template ou print), URL → email, variações, tradução. 6 layouts × 3 temas = 18 combinações. Envio por Resend. |
| SEO e blog | Keywords reais do Google Suggest (+ DataForSEO opcional), clusters, artigos completos com FAQ e meta, capa. Publicação no WordPress ou por webhook. |
| Concorrentes | Procura anunciantes na Meta Ad Library, puxa os anúncios ativos (com dias ativos) e clona a ideia com a tua marca. |
| Swipe | Direita aprova, esquerda descarta, cima guarda, "+3" gera parecidos. O feedback entra nos prompts seguintes. |
| Piloto automático | Lote noturno (produto × referência × ângulo, com peso por score), agendamento automático, horários e posts por semana, % de vídeos. |
| Publicação | Instagram (post, carrossel, reels, stories), Facebook, LinkedIn (imagem, várias imagens, vídeo), TikTok (vídeo e fotos), WordPress, webhook. |
| Anúncios Meta | Campanha, conjunto, criativo e anúncio criados **em pausa**. Ativar/pausar, orçamento, sugestões de orçamento com base em dados reais. |
| Resultados | Métricas IG, FB e Ads. Os scores das referências e dos ângulos sobem ou descem com os resultados. Relatórios diário, semanal e mensal com recomendações. |
| Chat | Agente com ferramentas: cria conteúdo, analisa concorrentes e métricas, guarda regras ("nunca uses emojis"), agenda. |
| Tarefas agendadas | "Todas as segundas, 3 posts de oferta": correm sozinhas pelo agente. |
| Multi-marca | Várias marcas por workspace, com segurança por linha (RLS). |

## Instalação (tudo pelo browser)

1. **Supabase** → novo projeto → SQL Editor → corre `supabase/migrations/0001_init.sql` e depois `0002_seed.sql`.
   Em Authentication → URL Configuration põe o teu `SITE_URL` e `SITE_URL/auth/callback`.
2. **Netlify** → Add new site → Import from GitHub → este repositório. O `netlify.toml` já trata do resto.
3. **Variáveis**: em Site settings → Environment variables, copia as de `.env.example` e preenche. As obrigatórias são Supabase, `TOKEN_SECRET`, `WORKER_SECRET`, `SITE_URL` e `OPENAI_API_KEY`. Para vídeo, `FAL_KEY`.
4. Faz deploy e abre o site → Criar conta → cola o URL do negócio.

### Ligar as redes

- **Meta**: em developers.facebook.com cria uma app do tipo *Business*, junta os produtos *Facebook Login for Business*, *Instagram Graph API* e *Marketing API*. Redirect URI: `SITE_URL/api/oauth/meta/callback`. Para outras pessoas usarem, a Meta tem de rever a app (App Review). Até lá funciona com as tuas contas e com os testers que adicionares.
- **LinkedIn**: app em linkedin.com/developers com *Sign In with LinkedIn (OpenID)* e *Share on LinkedIn*. Redirect: `SITE_URL/api/oauth/linkedin/callback`.
- **TikTok**: app em developers.tiktok.com com *Login Kit* e *Content Posting API*. Redirect: `SITE_URL/api/oauth/tiktok/callback`. Verifica o domínio do Supabase Storage (PULL_FROM_URL). Até a TikTok auditar a app, os posts ficam privados.
- **Concorrentes**: a Ad Library usa o token da Meta ligada. Confirma a tua identidade em facebook.com/ads/library/api.

## Como corre por dentro

```
URL ─► scan (scrape + Brand DNA) ─► audit + keywords + 1.º lote
cron (10 min) ─► publicações vencidas · lote 2h · agendar 3h · métricas 6h · relatórios 7h · concorrentes à segunda · tarefas
jobs (Postgres, SKIP LOCKED) ─► worker-background (Netlify, 15 min, 4 em paralelo)
gen_images ─► conceitos (LLM + visão da referência) ─► render_image (gpt-image com produto + logo + referência)
gen_video ─► roteiro ─► frame inicial ─► Wan 2.2 (i2v + voz junta | UGC: voz → speech-to-video) ─► storage
métricas ─► score das referências e dos ângulos ─► o lote seguinte escolhe melhor
```

Sem Netlify (por exemplo localmente), o botão **Canais & conta → Processar agora** corre a fila à mão.

## Custos variáveis (estimativa)

O texto custa cêntimos. O grosso é a imagem (`OPENAI_IMAGE_QUALITY=medium` é o equilíbrio) e o vídeo. Wan 2.2 no fal.ai: imagem/texto → vídeo ~0,04–0,08 $ por segundo (480p–720p); UGC speech-to-video ~0,10–0,20 $ por segundo. O Wan é Apache 2.0: no futuro dá para correr no teu próprio GPU e o custo de vídeo cai para zero. Com um lote de 12 ideias por noite, o custo de cada cliente depende sobretudo de quantas imagens e vídeos geras. Confirma os preços atuais nas páginas da OpenAI e do fal.ai.

## Skills de marketing (cérebro da IA)

A pasta `skills/` tem 54 skills: as 53 da [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) (MIT) + `lumin-pt` (regras para Portugal).
Cada geração carrega as skills certas automaticamente: anúncios → `ad-creative` + `copywriting` + `marketing-psychology`, emails → `emails`, blog → `ai-seo`, orçamento → `ads`, relatórios → `analytics`, auditoria → `marketing-plan` + `offers` + `cro`.

- Para mudar ou acrescentar uma skill: edita/cria `skills/<nome>/SKILL.md`. O build (`npm run prebuild`) regenera `src/lib/skills.generated.ts`.
- Nos prompts: `askJSON({ skills: ['copywriting'], ... })`.

## Agente de anúncios (piloto automático com cartão)

Em **Piloto automático → Agente de anúncios**. Todos os dias às 8h:
métricas Meta (14 dias) → decisão com a skill `ads` → aplica só dentro dos limites → regista em `ad_decisions`.

- **Teto diário total** (€): nunca é ultrapassado.
- **Subida máx. por dia** (%): escala aos poucos.
- Pausar/reduzir, escalar e criar criativos novos podem ser automáticos ou ficar "à espera de ti" (Aprovar/Recusar no telemóvel).
- Lançar campanhas novas **continua a exigir o teu OK** (são criadas em pausa).

Antes de usar: corre `supabase/migrations/0003_ads_autopilot.sql` no SQL Editor do Supabase.
