import type OpenAI from 'openai';
import { ai, SMART_MODEL } from './ai';
import { brandContext } from './dna';
import { db } from './supabase/admin';
import type { Brand } from './types';

/*
 * "Chat com o LUMIN": um agente com ferramentas que cria conteúdo, analisa concorrentes,
 * responde a perguntas de marketing e aprende instruções ("mais divertido", "nunca uses emojis").
 */
const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  fn('create_images', 'Cria anúncios/posts de imagem. Usa quando pedem posts, anúncios, criativos, imagens.', {
    n: { type: 'integer', minimum: 1, maximum: 8 }, aspect: { type: 'string', enum: ['square', 'feed', 'story', 'landscape'] },
    idea: { type: 'string' }, product_name: { type: 'string' }, angle: { type: 'string' }, language: { type: 'string' },
    competitor_ad_id: { type: 'string', description: 'id de um anúncio de concorrente a clonar (estrutura)' },
  }, ['n']),
  fn('create_carousel', 'Cria um carrossel (vários slides).', { topic: { type: 'string' }, slides: { type: 'integer', minimum: 3, maximum: 10 }, language: { type: 'string' } }, ['topic']),
  fn('create_video', 'Cria um reel/vídeo curto. method=ugc para estilo pessoa real a falar.', { idea: { type: 'string' }, method: { type: 'string', enum: ['create', 'ugc'] }, product_name: { type: 'string' }, language: { type: 'string' } }, ['idea']),
  fn('create_email', 'Cria email(s) de marketing.', { topic: { type: 'string' }, n: { type: 'integer', minimum: 1, maximum: 6 }, language: { type: 'string' } }, ['topic']),
  fn('create_blog', 'Cria artigo de blog SEO.', { keyword: { type: 'string' }, topic: { type: 'string' }, language: { type: 'string' } }, []),
  fn('competitor_insights', 'Lê os anúncios ativos dos concorrentes guardados para encontrar ângulos, ofertas e lacunas.', { question: { type: 'string' } }, ['question']),
  fn('performance', 'Lê métricas e conteúdo dos últimos dias.', { days: { type: 'integer', minimum: 1, maximum: 90 } }, []),
  fn('remember_rule', 'Guarda uma instrução permanente de marca (tom, palavras a evitar, estilo visual).', { rule: { type: 'string' }, kind: { type: 'string', enum: ['do', 'dont', 'tone'] } }, ['rule', 'kind']),
  fn('fill_calendar', 'Agenda automaticamente o conteúdo aprovado nos canais do piloto automático.', {}, []),
];

function fn(name: string, description: string, properties: Record<string, unknown>, required: string[]): OpenAI.Chat.Completions.ChatCompletionTool {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } };
}

async function productId(brandId: string, name?: string) {
  if (!name) return null;
  const { data } = await db().from('products').select('id').eq('brand_id', brandId).ilike('name', `%${name}%`).limit(1).maybeSingle();
  return data?.id ?? null;
}

async function callTool(brand: Brand, name: string, args: any): Promise<string> {
  const { enqueue, kick } = await import('./jobs');
  const ctx = { brandId: brand.id, orgId: brand.org_id };
  const lang = args.language || brand.languages?.[0] || 'pt-PT';
  switch (name) {
    case 'create_images': {
      let refId: string | null = null;
      if (args.competitor_ad_id) {
        const { data: ad } = await db().from('competitor_ads').select('*').eq('id', args.competitor_ad_id).eq('brand_id', brand.id).maybeSingle();
        if (ad) {
          const { data: r } = await db().from('refs').insert({ org_id: brand.org_id, brand_id: brand.id, name: `Concorrente: ${ad.page_name}`, niche: brand.niche ?? 'geral', blueprint: `Anúncio ativo há ${ad.days_running ?? '?'} dias. Texto original (NÃO copiar, só o ângulo): ${ad.body ?? ''}`, image_url: ad.image_url, source: 'competitor' }).select('id').single();
          refId = r?.id ?? null;
        }
      }
      await enqueue('gen_images', { n: args.n ?? 3, aspect: args.aspect ?? 'feed', note: args.idea, angle: args.angle, productId: await productId(brand.id, args.product_name), refId, language: lang, method: 'chat' }, ctx);
      kick();
      return `A criar ${args.n ?? 3} criativo(s). Aparecem na Biblioteca e no Swipe em 1-3 minutos.`;
    }
    case 'create_carousel':
      await enqueue('gen_carousel', { topic: args.topic, slides: args.slides ?? 5, aspect: 'feed', language: lang }, ctx); kick();
      return 'Carrossel em criação.';
    case 'create_video':
      await enqueue('gen_video', { method: args.method ?? 'create', idea: args.idea, productId: await productId(brand.id, args.product_name), language: lang }, ctx); kick();
      return 'Vídeo em criação (3-8 minutos).';
    case 'create_email':
      await enqueue('gen_email', { method: (args.n ?? 1) > 1 ? 'swipe' : 'create', n: args.n ?? 1, topic: args.topic, language: lang }, ctx); kick();
      return 'Email(s) em criação.';
    case 'create_blog':
      await enqueue('gen_blog', { method: 'create', keyword: args.keyword, topic: args.topic, language: lang }, ctx); kick();
      return 'Artigo em criação.';
    case 'competitor_insights': {
      const { data } = await db().from('competitor_ads').select('id, page_name, body, title, days_running').eq('brand_id', brand.id).order('days_running', { ascending: false }).limit(30);
      if (!data?.length) return 'Ainda não há concorrentes adicionados. Sugere ao cliente adicionar em Concorrentes.';
      return JSON.stringify(data.map((d) => ({ id: d.id, marca: d.page_name, dias_ativo: d.days_running, texto: (d.body ?? '').slice(0, 300), titulo: d.title })));
    }
    case 'performance': {
      const since = new Date(Date.now() - (args.days ?? 14) * 864e5).toISOString().slice(0, 10);
      const { data: m } = await db().from('metrics').select('provider, day, reach, impressions, clicks, likes, comments, shares, saves, spend, conversions, assets(title, angle)').eq('brand_id', brand.id).gte('day', since).limit(200);
      const { count } = await db().from('calendar').select('id', { count: 'exact', head: true }).eq('brand_id', brand.id).eq('status', 'published').gte('scheduled_at', since);
      return JSON.stringify({ publicados: count, metricas: m ?? [] }).slice(0, 8000);
    }
    case 'remember_rule': {
      const patch: Partial<Brand> = {};
      if (args.kind === 'tone') patch.tone = args.rule;
      if (args.kind === 'do') patch.dos = [...(brand.dos ?? []), args.rule];
      if (args.kind === 'dont') patch.donts = [...(brand.donts ?? []), args.rule];
      await db().from('brands').update(patch).eq('id', brand.id);
      await db().from('feedback').insert({ brand_id: brand.id, action: 'instruction', note: args.rule });
      return 'Regra guardada. Os próximos conteúdos já a seguem.';
    }
    case 'fill_calendar': {
      const { autoSchedule } = await import('./autopilot');
      const n = await autoSchedule(brand.id);
      return n ? `${n} publicação(ões) agendada(s).` : 'Nada para agendar: aprova conteúdo no Swipe e escolhe os canais no Piloto automático.';
    }
  }
  return 'Ferramenta desconhecida';
}

const SYSTEM = (b: Brand) => `És o LUMIN, o diretor de marketing com IA desta marca. Falas na língua do utilizador (por defeito português de Portugal), de forma direta e prática.
Podes criar conteúdo com as ferramentas, analisar concorrentes e métricas, e guardar regras de marca.
Quando o utilizador dá uma instrução de estilo ("mais divertido", "sem emojis"), usa remember_rule.
Quando pede conteúdo, cria-o logo com as ferramentas (não peças confirmação para coisas simples).
Nunca prometas resultados garantidos. Nunca copies anúncios de concorrentes: recria só a ideia/estrutura.

${brandContext(b)}`;

export async function chat(brandId: string, message: string, persist = true) {
  const { data: b } = await db().from('brands').select('*').eq('id', brandId).single();
  const brand = b as Brand;
  const { data: hist } = await db().from('chat_messages').select('role, content').eq('brand_id', brandId).order('created_at', { ascending: false }).limit(16);
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: 'system', content: SYSTEM(brand) },
    ...((hist ?? []).reverse().map((h) => ({ role: h.role as 'user' | 'assistant', content: h.content }))),
    { role: 'user', content: message },
  ];
  const actions: string[] = [];
  let reply = '';
  for (let turn = 0; turn < 5; turn++) {
    const res = await ai().chat.completions.create({ model: SMART_MODEL, messages, tools });
    const msg = res.choices[0].message;
    messages.push(msg);
    if (!msg.tool_calls?.length) { reply = msg.content ?? ''; break; }
    for (const tc of msg.tool_calls) {
      if (tc.type !== 'function') continue;
      let out: string;
      try { out = await callTool(brand, tc.function.name, JSON.parse(tc.function.arguments || '{}')); }
      catch (e) { out = 'Erro: ' + (e as Error).message; }
      actions.push(tc.function.name);
      messages.push({ role: 'tool', tool_call_id: tc.id, content: out });
    }
  }
  if (persist) {
    await db().from('chat_messages').insert([
      { brand_id: brandId, role: 'user', content: message },
      { brand_id: brandId, role: 'assistant', content: reply || 'Feito.', meta: { actions } },
    ]);
  }
  return { reply: reply || 'Feito.', actions };
}

/** Tarefas agendadas ("todas as segundas, 3 posts de oferta") correm pelo mesmo agente. */
export const runInstruction = (brandId: string, instruction: string) => chat(brandId, `[Tarefa agendada] ${instruction}`, false);
