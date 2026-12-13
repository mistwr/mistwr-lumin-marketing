import OpenAI, { toFile } from 'openai';
import { z } from 'zod';
import { withSkills, type SkillName } from './skills';

let client: OpenAI | null = null;
export const ai = () => (client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY }));

export const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || 'gpt-5.4-mini';
export const SMART_MODEL = process.env.OPENAI_SMART_MODEL || 'gpt-5.4';
export const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
export const TTS_MODEL = process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts';

type Content = string | OpenAI.Chat.Completions.ChatCompletionContentPart[];

/** Pede JSON ao modelo e valida com zod. Repete 1x se o JSON vier inválido. */
export async function askJSON<T>(opts: {
  system: string;
  user: Content;
  schema: z.ZodType<T>;
  model?: string;
  /** Skills de marketing a carregar (ver /skills). */
  skills?: SkillName[];
  lang?: string;
}): Promise<T> {
  let last: unknown;
  const system = withSkills(opts.system, opts.skills, { lang: opts.lang });
  for (let i = 0; i < 2; i++) {
    const res = await ai().chat.completions.create({
      model: opts.model ?? TEXT_MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system + '\nResponde APENAS com um objeto JSON válido.' },
        { role: 'user', content: opts.user },
      ],
    });
    const raw = res.choices[0]?.message?.content ?? '{}';
    try {
      return opts.schema.parse(JSON.parse(raw));
    } catch (e) {
      last = e;
    }
  }
  throw new Error('A IA devolveu JSON inválido: ' + String(last));
}

export async function askText(system: string, user: Content, model = TEXT_MODEL, skills: SkillName[] = [], lang?: string) {
  const res = await ai().chat.completions.create({
    model,
    messages: [{ role: 'system', content: withSkills(system, skills, { lang }) }, { role: 'user', content: user }],
  });
  return res.choices[0]?.message?.content?.trim() ?? '';
}

export const SIZES = {
  square: '1024x1024',
  feed: '1024x1536', // 2:3 (corta para 4:5 sem perder nada importante)
  story: '1024x1536',
  landscape: '1536x1024',
} as const;

async function urlToFile(url: string, name: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não consegui descarregar ${url}`);
  const type = r.headers.get('content-type') || 'image/png';
  return toFile(Buffer.from(await r.arrayBuffer()), name, { type });
}

/** Gera imagem. Com `images` usa o endpoint de edição (produto real + referência). */
export async function generateImage(opts: {
  prompt: string;
  aspect: keyof typeof SIZES;
  images?: string[];
  quality?: 'low' | 'medium' | 'high';
}): Promise<Buffer> {
  const size = SIZES[opts.aspect] ?? '1024x1024';
  const quality = opts.quality ?? ((process.env.OPENAI_IMAGE_QUALITY as 'low' | 'medium' | 'high') || 'medium');
  let b64: string | undefined;
  if (opts.images?.length) {
    const files = await Promise.all(opts.images.slice(0, 8).map((u, i) => urlToFile(u, `in-${i}.png`)));
    const res = await ai().images.edit({
      model: IMAGE_MODEL,
      image: files,
      prompt: opts.prompt,
      size,
      quality,
      input_fidelity: 'high',
    } as OpenAI.Images.ImageEditParamsNonStreaming);
    b64 = res.data?.[0]?.b64_json;
  } else {
    const res = await ai().images.generate({ model: IMAGE_MODEL, prompt: opts.prompt, size, quality } as OpenAI.Images.ImageGenerateParamsNonStreaming);
    b64 = res.data?.[0]?.b64_json;
  }
  if (!b64) throw new Error('O modelo de imagem não devolveu resultado');
  return Buffer.from(b64, 'base64');
}

/** Voz para reels/UGC. */
export async function speak(text: string, voice = 'alloy'): Promise<Buffer> {
  const res = await ai().audio.speech.create({ model: TTS_MODEL, voice, input: text, response_format: 'mp3' });
  return Buffer.from(await res.arrayBuffer());
}
